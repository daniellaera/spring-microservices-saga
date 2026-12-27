package com.daniellaera.orderservice.domain.model;

/** A line no shop sells: fewer than one piece, or nothing to pay. */
public class InvalidOrderItemException extends RuntimeException {

    public InvalidOrderItemException(String message) {
        super(message);
    }
}
