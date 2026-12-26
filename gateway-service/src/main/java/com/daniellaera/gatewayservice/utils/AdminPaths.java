package com.daniellaera.gatewayservice.utils;

import org.springframework.http.HttpMethod;
import org.springframework.http.server.PathContainer;
import org.springframework.web.util.pattern.PathPattern;
import org.springframework.web.util.pattern.PathPatternParser;

import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

/**
 * The requests only an ADMIN may make (ADR 4). The paths are matched as PathPatterns, exactly like the routes in
 * application.yml: a path the gateway would route to a service is recognised here however it is spelled. Comparing
 * the raw path as text let any user through with one encoded letter (/%61udit), because the service decodes it.
 */
final class AdminPaths {

    // HEAD runs a service's GET handler: whoever may not GET a path may not HEAD it either
    private static final Set<HttpMethod> READ = Set.of(HttpMethod.GET, HttpMethod.HEAD);
    private static final Set<HttpMethod> WRITE = Set.of(HttpMethod.POST, HttpMethod.PUT, HttpMethod.PATCH,
            HttpMethod.DELETE);

    private record Rule(Set<HttpMethod> methods, List<PathPattern> patterns) {

        static Rule of(Set<HttpMethod> methods, String... patterns) {
            return new Rule(methods, Stream.of(patterns).map(PathPatternParser.defaultInstance::parse).toList());
        }

        boolean matches(HttpMethod method, PathContainer path) {
            return methods.contains(method) && patterns.stream().anyMatch(pattern -> pattern.matches(path));
        }
    }

    // /orders/my, /orders/{id} and /orders/stream are the customer's own; the list of all orders is not
    private static final List<Rule> RULES = List.of(
            Rule.of(READ, "/orders", "/orders/", "/orders/stats/**", "/orders/export/**", "/orders/stream/all/**"),
            Rule.of(READ, "/transactions/**"),
            Rule.of(READ, "/audit/**"),
            Rule.of(WRITE, "/products/**"),
            Rule.of(Set.of(HttpMethod.POST, HttpMethod.DELETE), "/simulate/**"));

    private AdminPaths() {
    }

    static boolean match(HttpMethod method, PathContainer path) {
        return RULES.stream().anyMatch(rule -> rule.matches(method, path));
    }
}
