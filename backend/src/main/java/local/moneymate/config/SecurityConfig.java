package local.moneymate.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;

import java.net.URI;
import java.util.Arrays;
import java.util.List;

@Configuration
public class SecurityConfig {
    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .cors(Customizer.withDefaults())
                .csrf(csrf -> csrf.csrfTokenRepository(new HttpSessionCsrfTokenRepository()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/api/auth/csrf", "/api/auth/login", "/api/auth/register").permitAll()
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        .requestMatchers("/actuator/health").permitAll()
                        .anyRequest().authenticated())
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint((request, response, error) -> {
                            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                            response.setContentType("application/json");
                            response.getWriter().write("{\"message\":\"Sign in to continue.\"}");
                        })
                        .accessDeniedHandler((request, response, error) -> {
                            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                            response.setContentType("application/json");
                            response.getWriter().write("{\"message\":\"Request verification failed. Refresh and try again.\"}");
                        }));
        return http.build();
    }

    @Bean
    AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
        return configuration.getAuthenticationManager();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource(
            @Value("${moneymate.cors.allowed-origins}") String allowedOrigins) {
        List<String> patterns = Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .toList();
        return request -> {
            CorsConfiguration configuration = new CorsConfiguration();
            configuration.setAllowedOriginPatterns(patterns);
            String origin = request.getHeader("Origin");
            if (origin != null && isSameAppOrigin(request, origin)) {
                // The frontend and API share an origin. Trust that exact origin
                // when it is forwarded through nginx/Cloudflare, including a
                // newly generated trycloudflare.com hostname.
                configuration.addAllowedOrigin(origin);
            }
            configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
            configuration.setAllowedHeaders(List.of("*"));
            configuration.setAllowCredentials(true);
            return configuration;
        };
    }

    private static boolean isSameAppOrigin(HttpServletRequest request, String origin) {
        try {
            String forwardedScheme = firstHeaderValue(request.getHeader("X-Forwarded-Proto"));
            String scheme = forwardedScheme.isBlank() ? request.getScheme() : forwardedScheme;
            String forwardedHost = firstHeaderValue(request.getHeader("X-Forwarded-Host"));
            String host = forwardedHost.isBlank() ? request.getServerName() : forwardedHost;
            URI requestOrigin = URI.create(scheme + "://" + host);
            URI browserOrigin = URI.create(origin);
            if (requestOrigin.getHost() == null || browserOrigin.getHost() == null
                    || browserOrigin.getUserInfo() != null
                    || (browserOrigin.getRawPath() != null && !browserOrigin.getRawPath().isEmpty())
                    || browserOrigin.getRawQuery() != null
                    || browserOrigin.getRawFragment() != null) {
                return false;
            }
            int requestPort = requestOrigin.getPort() >= 0
                    ? requestOrigin.getPort() : request.getServerPort();
            int browserPort = effectivePort(browserOrigin);
            return requestOrigin.getScheme().equalsIgnoreCase(browserOrigin.getScheme())
                    && requestOrigin.getHost().equalsIgnoreCase(browserOrigin.getHost())
                    && requestPort == browserPort;
        } catch (IllegalArgumentException invalidOrigin) {
            return false;
        }
    }

    private static String firstHeaderValue(String value) {
        return value == null ? "" : value.split(",", 2)[0].trim();
    }

    private static int effectivePort(URI uri) {
        if (uri.getPort() >= 0) return uri.getPort();
        return "https".equalsIgnoreCase(uri.getScheme()) ? 443 : 80;
    }
}
