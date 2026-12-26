package com.daniellaera.orderservice.config;

import com.daniellaera.orderservice.application.ApplyPaymentResultService;
import com.daniellaera.orderservice.application.GetOrderService;
import com.daniellaera.orderservice.application.ListOrdersService;
import com.daniellaera.orderservice.application.OrderStatsService;
import com.daniellaera.orderservice.application.PlaceOrderService;
import com.daniellaera.orderservice.application.ReportDeadLetteredResultService;
import com.daniellaera.orderservice.domain.port.out.AuditTrail;
import com.daniellaera.orderservice.domain.port.out.OrderEventPublisher;
import com.daniellaera.orderservice.domain.port.out.OrderRepository;
import com.daniellaera.orderservice.domain.port.out.OrderStatsRepository;
import com.daniellaera.orderservice.domain.port.out.OrderStatusNotifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;

@Configuration(proxyBeanMethods = false)
public class OrderUseCaseConfig {

    @Bean
    public PlaceOrderService placeOrderService(OrderRepository orderRepository,
                                               OrderEventPublisher orderEventPublisher,
                                               AuditTrail auditTrail,
                                               OrderStatusNotifier orderStatusNotifier) {
        return new PlaceOrderService(orderRepository, orderEventPublisher, auditTrail, orderStatusNotifier);
    }

    @Bean
    public GetOrderService getOrderService(OrderRepository orderRepository) {
        return new GetOrderService(orderRepository);
    }

    @Bean
    public ListOrdersService listOrdersService(OrderRepository orderRepository,
                                               @Value("${order.export.max-orders:5000}") int maxExportedOrders) {
        return new ListOrdersService(orderRepository, maxExportedOrders);
    }

    @Bean
    public OrderStatsService orderStatsService(OrderStatsRepository orderStatsRepository) {
        return new OrderStatsService(orderStatsRepository, Clock.systemUTC());
    }

    @Bean
    public ApplyPaymentResultService applyPaymentResultService(OrderRepository orderRepository,
                                                               AuditTrail auditTrail,
                                                               OrderStatusNotifier orderStatusNotifier) {
        return new ApplyPaymentResultService(orderRepository, auditTrail, orderStatusNotifier);
    }

    @Bean
    public ReportDeadLetteredResultService reportDeadLetteredResultService(AuditTrail auditTrail) {
        return new ReportDeadLetteredResultService(auditTrail);
    }
}
