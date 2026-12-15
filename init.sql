CREATE TABLE IF NOT EXISTS store (
 id TINYINT PRIMARY KEY, is_open BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS menus (
 id INT PRIMARY KEY, category VARCHAR(20) NOT NULL, name VARCHAR(80) NOT NULL,
 image_url VARCHAR(200) NOT NULL, price INT UNSIGNED NOT NULL, sold_out BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS orders (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 order_type ENUM('MOBILE','ONSITE') NOT NULL,
 status ENUM('RECEIVED','COOKING','COMPLETED') NOT NULL DEFAULT 'RECEIVED',
 total_price INT UNSIGNED NOT NULL, guest_token_hash CHAR(64),
 request_key CHAR(64) NOT NULL UNIQUE, created_at DATETIME NOT NULL, completed_at DATETIME,
 INDEX(guest_token_hash), INDEX(created_at), INDEX(completed_at), INDEX(status)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS order_items (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, order_id INT UNSIGNED NOT NULL,
 menu_id INT NOT NULL, menu_name VARCHAR(80) NOT NULL, quantity INT UNSIGNED NOT NULL,
 price INT UNSIGNED NOT NULL,
 FOREIGN KEY(order_id) REFERENCES orders(id), FOREIGN KEY(menu_id) REFERENCES menus(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO store(id) VALUES(1) ON DUPLICATE KEY UPDATE id=id;
INSERT INTO menus(id,category,name,image_url,price) VALUES
 (1,'메인','불고기버거','/menu.png',5000),
 (2,'메인','새우버거','/menu.png',5500),
 (3,'메인','치킨버거','/menu.png',6000),
 (4,'사이드','감자튀김','/menu.png',2500),
 (5,'사이드','콜라','/menu.png',1500)
 ON DUPLICATE KEY UPDATE id=id;
