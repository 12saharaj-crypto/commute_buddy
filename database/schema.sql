CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  college_email VARCHAR(254) NOT NULL,
  whatsapp_phone VARCHAR(16) NOT NULL,
  password_hash VARCHAR(200) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY users_college_email_unique (college_email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rides (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  creator_user_id BIGINT UNSIGNED NOT NULL,
  origin_hub VARCHAR(120) NOT NULL,
  destination VARCHAR(160) NOT NULL DEFAULT 'Campus Main Gate',
  departure_time TIME NOT NULL,
  days VARCHAR(80) NOT NULL,
  mode ENUM('Auto Pool', 'Cab Share', 'Two-Wheeler', 'Car') NOT NULL,
  available_seats TINYINT UNSIGNED NOT NULL,
  estimated_cost_per_seat DECIMAL(8, 2) NOT NULL,
  notes VARCHAR(500) NOT NULL DEFAULT '',
  status ENUM('ACTIVE', 'FULL', 'CANCELLED') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY rides_status_departure_time_index (status, departure_time),
  KEY rides_creator_created_at_index (creator_user_id, created_at),
  CONSTRAINT rides_creator_user_fk
    FOREIGN KEY (creator_user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;