package com.daniellaera.inventoryservice.application;

import com.daniellaera.inventoryservice.application.fakes.InMemoryProductRepository;
import com.daniellaera.inventoryservice.application.fakes.InMemoryStockReservationRepository;
import com.daniellaera.inventoryservice.application.fakes.RecordingAuditTrail;
import com.daniellaera.inventoryservice.application.fakes.RecordingInventoryResultPublisher;
import com.daniellaera.inventoryservice.application.fakes.RecordingProductListCache;
import com.daniellaera.inventoryservice.domain.model.OrderLine;
import com.daniellaera.inventoryservice.domain.model.ReservationDecision;
import com.daniellaera.inventoryservice.domain.port.in.ReserveStockCommand;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** The browser names the prices of an order; only the shop's own are accepted, and nothing is reserved otherwise. */
class OrderPriceCheckTest {

    private final InMemoryProductRepository products = new InMemoryProductRepository();
    private final InMemoryStockReservationRepository reservations = new InMemoryStockReservationRepository();
    private final RecordingAuditTrail auditTrail = new RecordingAuditTrail();
    private final RecordingInventoryResultPublisher publisher = new RecordingInventoryResultPublisher();
    private final RecordingProductListCache productListCache = new RecordingProductListCache();
    private final ReserveStockService service = new ReserveStockService(reservations,
            new StockReserver(products, reservations, auditTrail, productListCache), publisher, 3);

    @BeforeEach
    void setUp() {
        products.given("iPhone", 10, "999.99");
        products.given("Case", 10, "20.00");
        products.given("Unpriced", 10, "0.00");
    }

    // ─── accepted ────────────────────────────────────────────────────────────

    @Test
    void theShopsOwnPrices_areAccepted() {
        assertApproved(order("2019.98", line("iPhone", 2, "999.99", "1999.98"), line("Case", 1, "20.00", "20.00")));

        assertThat(products.quantityOf("iPhone")).isEqualTo(8);
        assertThat(products.quantityOf("Case")).isEqualTo(9);
    }

    @ParameterizedTest
    @CsvSource({"20, 20, 20", "20.0, 20.000, 2E+1", "20.00, 20.00, 20.00"})
    void prices_areComparedByValue_notByScale(String price, String lineTotal, String total) {
        assertApproved(order(total, line("Case", 1, price, lineTotal)));
    }

    // ─── another price ───────────────────────────────────────────────────────

    @ParameterizedTest
    @ValueSource(strings = {"0.01", "999.98", "999.989999", "999.994", "1000.00", "0", "-999.99"})
    void anyOtherPrice_evenAHigherOne_isRejected(String price) {
        assertRejected("PRICE_MISMATCH", order(price, line("iPhone", 1, price, price)));
    }

    @Test
    void oneWrongPriceAmongRightOnes_rejectsTheWholeOrder() {
        assertRejected("PRICE_MISMATCH",
                order("21.00", line("Case", 1, "20.00", "20.00"), line("iPhone", 1, "1.00", "1.00")));
    }

    // the browser showed a list from before the change, which may well still be cached here
    @Test
    void aPriceMismatch_invalidatesTheProductList_soThatTheNextPageShowsThePrice() {
        service.reserve(order("0.01", line("iPhone", 1, "0.01", "0.01")));

        assertThat(productListCache.invalidations()).isEqualTo(1);
    }

    // ─── the right price, but another amount to pay ──────────────────────────

    @ParameterizedTest
    @ValueSource(strings = {"999.99", "0.01", "0", "-1999.98", "1999.97"})
    void aLineTotalThatIsNotPriceTimesQuantity_isRejected(String lineTotal) {
        assertRejected("TOTAL_MISMATCH", order(lineTotal, line("iPhone", 2, "999.99", lineTotal)));
    }

    @ParameterizedTest
    @ValueSource(strings = {"999.99", "20.00", "0.01", "0", "-1019.99", "1019.98", "1020.00"})
    void anOrderTotalThatIsNotTheSumOfItsLines_isRejected(String total) {
        assertRejected("TOTAL_MISMATCH",
                order(total, line("iPhone", 1, "999.99", "999.99"), line("Case", 1, "20.00", "20.00")));
    }

    // -49 cases would pay for an iPhone, and add to the stock
    @ParameterizedTest
    @ValueSource(ints = {0, -1, -49, Integer.MIN_VALUE})
    void aQuantityBelowOne_isRejected(int quantity) {
        BigDecimal lineTotal = new BigDecimal("20.00").multiply(BigDecimal.valueOf(quantity));
        assertRejected("INVALID_QUANTITY", order(lineTotal.add(new BigDecimal("999.99")).toPlainString(),
                line("iPhone", 1, "999.99", "999.99"), line("Case", quantity, "20.00", lineTotal.toPlainString())));
    }

    @Test
    void aMissingQuantity_isRejected() {
        assertRejected("INVALID_QUANTITY", order("20.00", line("Case", null, "20.00", "20.00")));
    }

    // each line alone fits the stock, both together do not
    @Test
    void theSameProductTwice_isRejected_insteadOfFailingOnTheReservationConstraint() {
        assertRejected("DUPLICATE_PRODUCT",
                order("240.00", line("Case", 6, "20.00", "120.00"), line("Case", 6, "20.00", "120.00")));
    }

    // ─── no price at all: an old message, or a replayed one ──────────────────

    @Test
    void anOrderWithoutPrices_isRejected_neverAcceptedInSilence() {
        assertRejected("PRICE_MISSING", order("999.99", line("iPhone", 1, null, "999.99")));
        assertRejected("PRICE_MISSING", order("999.99", line("iPhone", 1, "999.99", null)));
        assertRejected("PRICE_MISSING", order(null, line("iPhone", 1, "999.99", "999.99")));
        assertRejected("PRICE_MISSING", order(null, line("iPhone", 1, null, null)));
    }

    // the column's default is 0.00: such a product is not free
    @Test
    void aProductTheShopHasNoPriceFor_isNotSold() {
        assertRejected("PRICE_MISSING", order("0", line("Unpriced", 1, "0", "0")));
        assertRejected("PRICE_MISSING", order("5", line("Unpriced", 1, "5", "5")));
    }

    // ─── helpers ─────────────────────────────────────────────────────────────

    private void assertApproved(ReserveStockCommand order) {
        assertThat(service.reserve(order)).contains(ReservationDecision.APPROVED);
        assertThat(publisher.published()).last().satisfies(published -> {
            assertThat(published.decision()).isEqualTo(ReservationDecision.APPROVED);
            assertThat(published.reason()).isNull();
        });
    }

    private void assertRejected(String reason, ReserveStockCommand order) {
        assertThat(service.reserve(order)).contains(ReservationDecision.REJECTED);

        assertThat(publisher.published()).last().satisfies(published -> {
            assertThat(published.command()).isSameAs(order);
            assertThat(published.decision()).isEqualTo(ReservationDecision.REJECTED);
            assertThat(published.reason()).hasToString(reason);
        });
        assertThat(products.saved()).isEmpty();
        assertThat(reservations.all()).isEmpty();
        assertThat(auditTrail.audits()).isEmpty();
    }

    private static ReserveStockCommand order(String total, OrderLine... lines) {
        OrderLine first = lines[0];
        return new ReserveStockCommand(1L, first.productName(), first.quantity(), first.price(), decimal(total),
                "user@test.com", "pi_1", List.of(lines));
    }

    private static OrderLine line(String productName, Integer quantity, String price, String total) {
        return new OrderLine(productName, quantity, decimal(price), decimal(total));
    }

    private static BigDecimal decimal(String value) {
        return value == null ? null : new BigDecimal(value);
    }
}
