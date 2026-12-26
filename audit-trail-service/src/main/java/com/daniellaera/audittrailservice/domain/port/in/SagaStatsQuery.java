package com.daniellaera.audittrailservice.domain.port.in;

import com.daniellaera.audittrailservice.domain.model.SagaStats;
import com.daniellaera.audittrailservice.domain.model.StatsPeriod;

public interface SagaStatsQuery {

    SagaStats statsOf(StatsPeriod period);
}
