package com.daniellaera.audittrailservice.domain.model;

public record SagaStats(StatsPeriod period, SagaFlow flow, SagaIncidents incidents) {
}
