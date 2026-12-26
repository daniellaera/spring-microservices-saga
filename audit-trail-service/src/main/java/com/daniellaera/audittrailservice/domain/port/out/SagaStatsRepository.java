package com.daniellaera.audittrailservice.domain.port.out;

import com.daniellaera.audittrailservice.domain.model.SagaFlow;
import com.daniellaera.audittrailservice.domain.model.SagaIncidents;
import com.daniellaera.audittrailservice.domain.model.StatsPeriod;

/** Figures over the recorded saga events, aggregated where they are stored. */
public interface SagaStatsRepository {

    /** An order belongs to the period in which it was placed; what happened to it later counts too. */
    SagaFlow flowOf(StatsPeriod ordersPlacedIn);

    /** By the time they were recorded, latest first. */
    SagaIncidents incidentsIn(StatsPeriod period, int limit);
}
