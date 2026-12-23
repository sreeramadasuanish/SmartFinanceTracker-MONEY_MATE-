package local.moneymate.repository;

import local.moneymate.entity.UserPayeeRule;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface UserPayeeRuleRepository extends JpaRepository<UserPayeeRule, Long> {
    Optional<UserPayeeRule> findByUser_IdAndPayeeKey(Long userId, String payeeKey);
    List<UserPayeeRule> findAllByUser_IdAndPayeeKeyIn(Long userId, Collection<String> payeeKeys);
}
