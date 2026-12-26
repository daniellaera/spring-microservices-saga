package com.daniellaera.audittrailservice.application;

import com.daniellaera.audittrailservice.domain.model.SagaStats;
import com.daniellaera.audittrailservice.domain.model.StatsPeriod;
import com.daniellaera.audittrailservice.domain.port.in.SagaStatsQuery;
import com.daniellaera.audittrailservice.domain.port.out.SagaStatsRepository;

public class SagaStatsService implements SagaStatsQuery {

    static final int LISTED_INCIDENTS = 20;

    private final SagaStatsRepository repository;

    public SagaStatsService(SagaStatsRepository repository) {
        this.repository = repository;
    }

    @Override
    public SagaStats statsOf(StatsPeriod period) {
        return new SagaStats(period, repository.flowOf(period), repository.incidentsIn(period, LISTED_INCIDENTS));
    }
}
