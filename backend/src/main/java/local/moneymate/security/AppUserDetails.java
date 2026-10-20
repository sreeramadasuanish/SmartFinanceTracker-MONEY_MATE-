package local.moneymate.security;

import local.moneymate.entity.User;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.Collection;
import java.util.List;

public final class AppUserDetails implements UserDetails {
    private final Long id;
    private final String name;
    private final String email;
    private final String passwordHash;

    public AppUserDetails(User user) {
        id = user.getId();
        name = user.getName();
        email = user.getEmail();
        passwordHash = user.getPasswordHash();
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    @Override public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority("ROLE_USER"));
    }
    @Override public String getPassword() { return passwordHash; }
    @Override public String getUsername() { return email; }
    @Override public boolean isAccountNonExpired() { return true; }
    @Override public boolean isAccountNonLocked() { return true; }
    @Override public boolean isCredentialsNonExpired() { return true; }
    @Override public boolean isEnabled() { return passwordHash != null && !passwordHash.isBlank(); }
}
