package com.daniellaera.audittrailservice.domain.model;

import java.util.List;

/** The incidents recorded in a period: how many, and the latest ones. */
public record SagaIncidents(long count, List<SagaIncident> latest) {
}
