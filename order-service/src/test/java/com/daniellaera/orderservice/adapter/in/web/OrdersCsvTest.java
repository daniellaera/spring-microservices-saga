package com.daniellaera.orderservice.adapter.in.web;

import com.daniellaera.orderservice.domain.model.Order;
import com.daniellaera.orderservice.domain.model.OrderItem;
import com.daniellaera.orderservice.domain.model.OrderStatus;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class OrdersCsvTest {

    @Test
    void oneLinePerOrder_theItemsInOneCell_theTimeInUtc() {
        Order order = Order.restore(7L, "a@example.com", "pi_1", OrderStatus.CONFIRMED, new BigDecimal("250.50"),
                LocalDateTime.of(2026, 3, 28, 23, 0), "iPhone", 2, new BigDecimal("100.00"), List.of(
                        new OrderItem(1L, "iPhone", 2, new BigDecimal("100.00"), new BigDecimal("200.00")),
                        new OrderItem(2L, "Case, black", 1, new BigDecimal("50.50"), new BigDecimal("50.50"))));

        assertThat(OrdersCsv.of(List.of(order))).isEqualTo("""
                order_id,placed_at,status,customer,items,total_eur,payment_intent\r
                7,2026-03-28T23:00:00Z,CONFIRMED,a@example.com,"2 x iPhone + 1 x Case, black",250.50,pi_1\r
                """);
    }

    @Test
    void anOldOrder_hasItsOwnProduct_andEmptyCellsForWhatItLacks() {
        Order order = Order.restore(1L, null, null, OrderStatus.PENDING, null, null, "iPad", 3, null, List.of());

        assertThat(OrdersCsv.of(List.of(order))).endsWith("\r\n1,,PENDING,,3 x iPad,,\r\n");
    }

    @ParameterizedTest
    @ValueSource(strings = {"=1+1", "+1", "-1", "@SUM(A1)", "\t=1"})
    void aCellThatWouldBeAFormula_becomesText(String value) {
        assertThat(OrdersCsv.text(value)).isEqualTo("'" + value);
    }

    @Test
    void aFormulaAfterASemicolonOrALineBreak_becomesText_becauseSomeSpreadsheetsStartACellThere() {
        assertThat(OrdersCsv.text("x;=1+1")).isEqualTo("\"x;'=1+1\"");
        assertThat(OrdersCsv.text("x; @SUM(A1);-2")).isEqualTo("\"x;' @SUM(A1);'-2\"");
        assertThat(OrdersCsv.text("x\n=1+1")).isEqualTo("\"x\n'=1+1\"");
        assertThat(OrdersCsv.text("Anti-glare a@b.com 1+1")).isEqualTo("Anti-glare a@b.com 1+1");
    }

    @Test
    void quotesAndLineBreaks_stayInsideTheirCell() {
        assertThat(OrdersCsv.text("a \"b\"")).isEqualTo("\"a \"\"b\"\"\"");
        assertThat(OrdersCsv.text("a\nb")).isEqualTo("\"a\nb\"");
        assertThat(OrdersCsv.text("=HYPERLINK(\"http://x\",\"y\")")).isEqualTo("\"'=HYPERLINK(\"\"http://x\"\",\"\"y\"\")\"");
    }
}
