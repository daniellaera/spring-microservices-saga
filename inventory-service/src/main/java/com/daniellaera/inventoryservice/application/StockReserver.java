package com.daniellaera.inventoryservice.application;

import com.daniellaera.inventoryservice.domain.model.OrderLine;
import com.daniellaera.inventoryservice.domain.model.OrderPriceCheck;
import com.daniellaera.inventoryservice.domain.model.Product;
import com.daniellaera.inventoryservice.domain.model.RejectionReason;
import com.daniellaera.inventoryservice.domain.model.ReservationOutcome;
import com.daniellaera.inventoryservice.domain.model.StockReservation;
import com.daniellaera.inventoryservice.domain.model.UnknownProductException;
import com.daniellaera.inventoryservice.domain.port.in.ReserveStockCommand;
import com.daniellaera.inventoryservice.domain.port.out.AuditTrail;
import com.daniellaera.inventoryservice.domain.port.out.ProductListCache;
import com.daniellaera.inventoryservice.domain.port.out.ProductRepository;
import com.daniellaera.inventoryservice.domain.port.out.StockReservationRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;

/**
 * The transactional part of a reservation: product resolution, price check, stock check, reservation inserts and
 * deductions either all commit or all roll back. A separate bean from ReserveStockService so that the
 * transactional proxy applies (no self-invocation).
 */
public class StockReserver {

    private static final Logger log = LoggerFactory.getLogger(StockReserver.class);

    private final ProductRepository productRepository;
    private final StockReservationRepository stockReservationRepository;
    private final AuditTrail auditTrail;
    private final ProductListCache productListCache;

    public StockReserver(ProductRepository productRepository, StockReservationRepository stockReservationRepository,
                         AuditTrail auditTrail, ProductListCache productListCache) {
        this.productRepository = productRepository;
        this.stockReservationRepository = stockReservationRepository;
        this.auditTrail = auditTrail;
        this.productListCache = productListCache;
    }

    @Transactional
    public ReservationOutcome reserve(ReserveStockCommand command) {
        List<OrderLine> lines = command.lines();
        log.info("=== Inventory: received order {} with {} item(s)", command.orderId(), lines.size());

        // resolve and lock products up front, in name order (see ProductRepository.findByNameForUpdate): an
        // unknown product throws before any write and rolls back. One instance per name, as the persistence
        // context gives the same entity for a repeated product.
        Map<String, Product> productsByName = new LinkedHashMap<>();
        for (String name : inNameOrder(lines.stream().map(OrderLine::productName))) {
            productsByName.put(name, productRepository.findByNameForUpdate(name)
                    .orElseThrow(() -> new UnknownProductException(name)));
        }

        // under the lock, so a price can't change between this check and the reservation
        Optional<RejectionReason> wrongPrice = OrderPriceCheck.check(lines, command.totalAmount(), productsByName);
        if (wrongPrice.isPresent()) {
            log.warn("=== Inventory: orderId {} is not what the shop sells ({}): total {}, lines {}, shop prices {} — "
                    + "REJECTING order", command.orderId(), wrongPrice.get(), command.totalAmount(), lines,
                    productsByName.values().stream().map(p -> p.name() + "=" + p.price()).toList());
            if (wrongPrice.get() == RejectionReason.PRICE_MISMATCH) {
                // the customer may have seen a cached list from before a price change: the next one has the new price
                productListCache.invalidate();
            }
            return ReservationOutcome.rejected(wrongPrice.get());
        }

        boolean sufficientStock = lines.stream()
                .allMatch(line -> productsByName.get(line.productName()).canReserve(line.quantity()));
        if (!sufficientStock) {
            log.warn("=== Inventory: insufficient stock for orderId {} — REJECTING order", command.orderId());
            return ReservationOutcome.rejected(RejectionReason.INSUFFICIENT_STOCK);
        }

        for (OrderLine line : lines) {
            Product product = productsByName.get(line.productName());
            // reservation goes in before the deduction: the unique constraint on
            // (order_id, product_name) is the last-line idempotency guard
            stockReservationRepository.save(StockReservation.of(command.orderId(), line.productName(), line.quantity()));
            product.deduct(line.quantity());
            productRepository.save(product);
            log.info("=== Inventory: deducted {} x{} — {} remaining",
                    line.productName(), line.quantity(), product.quantity());
            // published only once the transaction has committed
            auditTrail.stockDeducted(product, line, command.orderId(), command.userEmail());
        }
        // invalidated only once the transaction has committed
        productListCache.invalidate();
        log.info("=== Inventory: stock reserved for orderId {}", command.orderId());
        return ReservationOutcome.approved();
    }

    static List<String> inNameOrder(Stream<String> productNames) {
        return productNames.distinct().sorted(Comparator.nullsFirst(Comparator.naturalOrder())).toList();
    }
}
