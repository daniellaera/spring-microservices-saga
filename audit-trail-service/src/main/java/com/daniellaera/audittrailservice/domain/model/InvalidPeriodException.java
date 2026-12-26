package com.daniellaera.audittrailservice.domain.model;

public class InvalidPeriodException extends RuntimeException {

    public InvalidPeriodException(String message) {
        super(message);
    }
}
