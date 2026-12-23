-- Apply once to an existing moneymate database.
ALTER TABLE transactions
  ADD COLUMN categorization_source VARCHAR(20) NOT NULL DEFAULT 'model';

CREATE TABLE user_payee_rules (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  payee_key VARCHAR(500) NOT NULL,
  category_id BIGINT NOT NULL,
  times_confirmed INT NOT NULL DEFAULT 1,
  last_updated TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_user_payee_rules_user_payee (user_id, payee_key),
  KEY idx_user_payee_rules_category (category_id),
  CONSTRAINT fk_user_payee_rules_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_payee_rules_category FOREIGN KEY (category_id) REFERENCES categories (id),
  CONSTRAINT chk_user_payee_rules_confirmed CHECK (times_confirmed >= 1)
) ENGINE=InnoDB;
