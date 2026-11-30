-- Version 12. Snowflake BIGINT primary keys. Fresh empty databases only.
-- Existing version 3/4 databases: run sales migration, then scripts/product/migrate-schema.mjs and scripts/product/migrate-comparison-schema.mjs while writes are stopped.
-- Existing version 11 databases: back up, stop writes, then run scripts/maintenance/migrate-finance-schema.mjs.
-- users
CREATE TABLE `users` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `dept_id` BIGINT UNSIGNED NULL,
  `enabled` TINYINT(1) NULL,
  `real_name` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `username` VARCHAR(191) NULL,
  `password_hash` VARCHAR(255) NULL,
  `seed_source` TEXT NULL,
  CHECK (`enabled` IS NULL OR `enabled` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  UNIQUE KEY (tenant_id, username),
  KEY (`tenant_id`),
  KEY (`dept_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='权限管理：登录账号主表';

-- users.roleIds
CREATE TABLE `user_roles` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `role_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `users` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='权限管理：登录账号／角色分配关联；所属表：users';

-- users.roles
CREATE TABLE `users_roles` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `users` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='权限管理：登录账号／兼容角色名称列表（正式角色分配见 user_roles）；所属表：users';

-- roles
CREATE TABLE `roles` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `enabled` TINYINT(1) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `description` TEXT NULL,
  `system` TINYINT(1) NULL,
  `code` VARCHAR(191) NULL,
  CHECK (`enabled` IS NULL OR `enabled` IN (0,1)),
  CHECK (`system` IS NULL OR `system` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  UNIQUE KEY (tenant_id, code),
  KEY (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='权限管理：角色主表';

-- roles.policies
CREATE TABLE `role_permissions` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  `resource_type` VARCHAR(191) NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `scope` TEXT NULL,
  CHECK (scope IN ('none','self','dept','dept_tree','custom','all','collaboration','published','assigned_review','finance_source')),
  UNIQUE KEY (`parent_key`, `sort_order`),
  UNIQUE KEY (parent_key, `resource_type`),
  FOREIGN KEY (parent_key) REFERENCES `roles` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='权限管理：角色／资源权限策略；所属表：roles';

-- roles.policies.fields
CREATE TABLE `role_permission_fields` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  `field_name` VARCHAR(191) NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `read` TEXT NULL,
  `write` TINYINT(1) NULL,
  CHECK (`write` IS NULL OR `write` IN (0,1)),
  CHECK (`read` IN ('hidden','mask','full')),
  UNIQUE KEY (`parent_key`, `sort_order`),
  UNIQUE KEY (parent_key, `field_name`),
  FOREIGN KEY (parent_key) REFERENCES `role_permissions` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='权限管理：角色／资源权限策略／字段读写权限；所属表：role_permissions';

-- roles.policies.actions
CREATE TABLE `role_permission_actions` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `action_name` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `role_permissions` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='权限管理：角色／资源权限策略／允许操作；所属表：role_permissions';

-- roles.policies.deptIds
CREATE TABLE `role_permission_departments` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `department_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `role_permissions` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='权限管理：角色／资源权限策略／数据范围部门；所属表：role_permissions';

-- depts
CREATE TABLE `departments` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `parent_id` BIGINT UNSIGNED NULL,
  `tenant_id` VARCHAR(191) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='权限管理：部门树主表';

-- document
CREATE TABLE `documents` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `cost` DECIMAL(24,6) NULL,
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `budget` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `tenant_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `email` VARCHAR(255) NULL,
  `phone` VARCHAR(255) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='资源管理：文档主表';

-- customer
CREATE TABLE `customers` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `cost` DECIMAL(24,6) NULL,
  `name` VARCHAR(255) NULL,
  `email` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `phone` VARCHAR(255) NULL,
  `budget` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `tenant_id` VARCHAR(191) NULL,
  `customer_code` TEXT NULL,
  `industry` TEXT NULL,
  `customer_level` TEXT NULL,
  `customer_source` TEXT NULL,
  `finance_partner_id` VARCHAR(191) NULL,
  `customer_phase` VARCHAR(255) NULL,
  `region` VARCHAR(255) NULL,
  `tax_no` VARCHAR(255) NULL,
  `address` VARCHAR(255) NULL,
  `website` VARCHAR(255) NULL,
  `customer_tags` VARCHAR(255) NULL,
  `next_review_date` DATE NULL,
  `customer_pool` VARCHAR(32) NULL,
  `customer_revision` DECIMAL(24,6) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='客户管理：客户档案主表';

-- customer.contacts
CREATE TABLE `customers_contacts` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `phone` VARCHAR(255) NULL,
  `role` TEXT NULL,
  `email` VARCHAR(255) NULL,
  `position` VARCHAR(255) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `customers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='客户管理：客户档案／联系人；所属表：customers';

-- project
CREATE TABLE `projects` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `cost` DECIMAL(24,6) NULL,
  `name` VARCHAR(255) NULL,
  `email` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `phone` VARCHAR(255) NULL,
  `budget` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `tenant_id` VARCHAR(191) NULL,
  `customer_id` BIGINT UNSIGNED NULL,
  `contract_id` VARCHAR(191) NULL,
  `project_manager_id` VARCHAR(191) NULL,
  `scope` TEXT NULL,
  `start_date` DATE NULL,
  `end_date` DATE NULL,
  `origin_contract_id` VARCHAR(191) NULL,
  `created_by` TEXT NULL,
  `created_at` DATETIME(3) NULL,
  `delivery_managed` TINYINT NULL,
  CHECK (`delivery_managed` IS NULL OR `delivery_managed` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='项目管理：项目档案主表';

-- project.planHistory
CREATE TABLE `projects_plan_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `change_id` VARCHAR(191) NULL,
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `projects` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='项目管理：项目档案／计划变更历史；所属表：projects';

-- project.planHistory.before
CREATE TABLE `projects_plan_history_before` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `scope` TEXT NULL,
  `start_date` DATE NULL,
  `end_date` DATE NULL,
  `budget` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `projects_plan_history` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='项目管理：项目档案／计划变更历史／变更前快照；所属表：projects_plan_history';

-- project.planHistory.after
CREATE TABLE `projects_plan_history_after` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `scope` TEXT NULL,
  `start_date` DATE NULL,
  `end_date` DATE NULL,
  `budget` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `projects_plan_history` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='项目管理：项目档案／计划变更历史／变更后快照；所属表：projects_plan_history';

-- grants
CREATE TABLE `resource_grants` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `enabled` TINYINT(1) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `expires_at` TEXT NULL,
  `subject_id` VARCHAR(191) NULL,
  `resource_id` VARCHAR(191) NULL,
  `subject_type` TEXT NULL,
  CHECK (`enabled` IS NULL OR `enabled` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='权限管理：资源专项授权主表';

-- grants.fields
CREATE TABLE `resource_grant_fields` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  `field_name` VARCHAR(191) NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `read` TEXT NULL,
  `write` TINYINT(1) NULL,
  CHECK (`write` IS NULL OR `write` IN (0,1)),
  CHECK (`read` IN ('hidden','mask','full')),
  UNIQUE KEY (`parent_key`, `sort_order`),
  UNIQUE KEY (parent_key, `field_name`),
  FOREIGN KEY (parent_key) REFERENCES `resource_grants` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='权限管理：资源专项授权／字段读写权限；所属表：resource_grants';

-- grants.actions
CREATE TABLE `resource_grant_actions` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `action_name` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `resource_grants` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='权限管理：资源专项授权／允许操作；所属表：resource_grants';

-- employees
CREATE TABLE `employees` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `email` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `phone` VARCHAR(255) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `gender` TEXT NULL,
  `status` VARCHAR(191) NULL,
  `grade_id` BIGINT UNSIGNED NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `bank_card` TEXT NULL,
  `id_number` TEXT NULL,
  `join_date` DATE NULL,
  `position` TEXT NULL,
  `tenant_id` VARCHAR(191) NULL,
  `birth_date` DATE NULL,
  `education` TEXT NULL,
  `residence` TEXT NULL,
  `employee_no` VARCHAR(191) NULL,
  `emergency_contact` TEXT NULL,
  `emergency_contact_phone` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：员工档案主表';

-- attendance
CREATE TABLE `attendance` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `check_in` TEXT NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `check_out` TEXT NULL,
  `tenant_id` VARCHAR(191) NULL,
  `work_date` DATE NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='考勤管理：每日考勤记录主表';

-- leaves
CREATE TABLE `leave_requests` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `end_at` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `reason` TEXT NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `start_at` TEXT NULL,
  `reviewer` TEXT NULL,
  `tenant_id` VARCHAR(191) NULL,
  `leave_type` TEXT NULL,
  `review_note` TEXT NULL,
  `reviewed_at` DATETIME(3) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='考勤管理：请假申请主表';

-- payroll_grade_standard
CREATE TABLE `payroll_grade_standard` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tax` DECIMAL(24,6) NULL,
  `name` VARCHAR(255) NULL,
  `note` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `grade_id` BIGINT UNSIGNED NULL,
  `revision` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `allowance` DECIMAL(24,6) NULL,
  `grade_code` TEXT NULL,
  `updated_at` DATETIME(3) NULL,
  `base_salary` DECIMAL(24,6) NULL,
  `department` TEXT NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `housing_fund` DECIMAL(24,6) NULL,
  `effective_month` TEXT NULL,
  `performance_base` DECIMAL(24,6) NULL,
  `social_insurance` DECIMAL(24,6) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`dept_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：职级薪资标准主表';

-- payroll_grade_standard.history
CREATE TABLE `payroll_grade_standard_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `note` TEXT NULL,
  `time` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_grade_standard` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：职级薪资标准／操作历史；所属表：payroll_grade_standard';

-- payroll_grade_standard.versions
CREATE TABLE `payroll_grade_standard_versions` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `base_salary` DECIMAL(24,6) NULL,
  `allowance` DECIMAL(24,6) NULL,
  `performance_base` DECIMAL(24,6) NULL,
  `social_insurance` DECIMAL(24,6) NULL,
  `housing_fund` DECIMAL(24,6) NULL,
  `tax` DECIMAL(24,6) NULL,
  `revision` DECIMAL(24,6) NULL,
  `note` TEXT NULL,
  `updated_at` DATETIME(3) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_grade_standard` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：职级薪资标准／生效版本；所属表：payroll_grade_standard';

-- biz_supplies
CREATE TABLE `biz_supplies` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `code` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `unit` TEXT NULL,
  `notes` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `minimum` DECIMAL(24,6) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `location` TEXT NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `specification` TEXT NULL,
  `created_by` TEXT NULL,
  `stock` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：办公用品库存主表';

-- biz_supplies.files
CREATE TABLE `biz_supplies_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_supplies` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：办公用品库存／附件信息；所属表：biz_supplies';

-- biz_supplies.history
CREATE TABLE `biz_supplies_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_supplies` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：办公用品库存／操作历史；所属表：biz_supplies';

-- biz_supplies.memberIds
CREATE TABLE `biz_supplies_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_supplies` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：办公用品库存／参与成员；所属表：biz_supplies';

-- fin_invoice
CREATE TABLE `fin_invoice` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `date` DATE NULL,
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `bill_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `tax_rate` DECIMAL(24,6) NULL,
  `version` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `direction` TEXT NULL,
  `net_amount` DECIMAL(24,6) NULL,
  `partner_id` BIGINT UNSIGNED NULL,
  `reference` TEXT NULL,
  `request_id` VARCHAR(191) NULL,
  `tax_amount` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `approver_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `request_hash` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：发票台账主表';

-- fin_invoice.files
CREATE TABLE `fin_invoice_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_invoice` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：发票台账／附件信息；所属表：fin_invoice';

-- fin_invoice.history
CREATE TABLE `fin_invoice_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `actor_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_invoice` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：发票台账／操作历史；所属表：fin_invoice';

-- fin_invoice.notesLog
CREATE TABLE `fin_invoice_notes_log` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_invoice` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：发票台账／备注记录；所属表：fin_invoice';

-- training_exam
CREATE TABLE `training_exam` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `end_at` DATETIME(3) NULL,
  `source` TEXT NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `paper_id` BIGINT UNSIGNED NULL,
  `start_at` DATETIME(3) NULL,
  `revision` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `paper_name` TEXT NULL,
  `pass_score` DECIMAL(24,6) NULL,
  `training_id` BIGINT UNSIGNED NULL,
  `_sample_batch` TEXT NULL,
  `duration_minutes` DECIMAL(24,6) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：考试安排主表';

-- training_exam.targets
CREATE TABLE `training_exam_targets` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `user_id` VARCHAR(191) NULL,
  `can_login` TINYINT(1) NULL,
  `department` TEXT NULL,
  `employee_id` VARCHAR(191) NULL,
  CHECK (`can_login` IS NULL OR `can_login` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `training_exam` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：考试安排／考试目标名单；所属表：training_exam';

-- training_exam.questions
CREATE TABLE `training_exam_questions` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `kind` TEXT NULL,
  `title` VARCHAR(255) NULL,
  `points` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `training_exam` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：考试安排／试题；所属表：training_exam';

-- training_exam.questions.answers
CREATE TABLE `training_exam_questions_answers` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `answer_text` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `training_exam_questions` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：考试安排／试题／参考答案；所属表：training_exam_questions';

-- training_exam.questions.options
CREATE TABLE `training_exam_questions_options` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `text` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `training_exam_questions` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：考试安排／试题／题目选项；所属表：training_exam_questions';

-- training_exam.employeeIds
CREATE TABLE `training_exam_employee_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `training_exam` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：考试安排／参试员工；所属表：training_exam';

-- office_event
CREATE TABLE `office_event` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `kind` TEXT NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `label` TEXT NULL,
  `person` TEXT NULL,
  `due_date` DATE NULL,
  `tenant_id` VARCHAR(191) NULL,
  `subject_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `amount` DECIMAL(24,6) NULL,
  `payment_id` VARCHAR(191) NULL,
  `delta` DECIMAL(24,6) NULL,
  `item_name` TEXT NULL,
  `location` TEXT NULL,
  `quantity` DECIMAL(24,6) NULL,
  `line_index` DECIMAL(24,6) NULL,
  `reference` TEXT NULL,
  `unit_price` DECIMAL(24,6) NULL,
  `purchase_id` VARCHAR(191) NULL,
  `disposition` TEXT NULL,
  `after` DECIMAL(24,6) NULL,
  `before` DECIMAL(24,6) NULL,
  `user_id` VARCHAR(191) NULL,
  `issue_id` VARCHAR(191) NULL,
  `stock_id` VARCHAR(191) NULL,
  `edition` TEXT NULL,
  `new_record_id` VARCHAR(191) NULL,
  `asset_id` VARCHAR(191) NULL,
  `previous_holder` TEXT NULL,
  `checklist` TEXT NULL,
  `employee_user_id` VARCHAR(191) NULL,
  `receipt_id` VARCHAR(191) NULL,
  `condition` TEXT NULL,
  `previous_location` TEXT NULL,
  `bill_id` BIGINT UNSIGNED NULL,
  `notice_id` VARCHAR(191) NULL,
  `request_id` VARCHAR(191) NULL,
  `plan_id` VARCHAR(191) NULL,
  `task_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='行政管理：办公办理事件与库存变动流水主表';

-- office_event.files
CREATE TABLE `office_event_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `mime_type` VARCHAR(255) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `office_event` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='行政管理：办公办理事件与库存变动流水／附件信息；所属表：office_event';

-- office_event.assetIds
CREATE TABLE `office_event_asset_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `office_event` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='行政管理：办公办理事件与库存变动流水／关联资产；所属表：office_event';

-- biz_handovers
CREATE TABLE `biz_handovers` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `due_date` DATE NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `category` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `checklist` TEXT NULL,
  `created_at` DATETIME(3) NULL,
  `handler_id` VARCHAR(191) NULL,
  `updated_at` DATETIME(3) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `employee_user_id` VARCHAR(191) NULL,
  `completed_at` DATETIME(3) NULL,
  `source_key` TEXT NULL,
  `created_by` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：入离职行政交接主表';

-- biz_handovers.files
CREATE TABLE `biz_handovers_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_handovers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：入离职行政交接／附件信息；所属表：biz_handovers';

-- biz_handovers.history
CREATE TABLE `biz_handovers_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_handovers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：入离职行政交接／操作历史；所属表：biz_handovers';

-- biz_handovers.memberIds
CREATE TABLE `biz_handovers_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_handovers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：入离职行政交接／参与成员；所属表：biz_handovers';

-- biz_handovers.tasks
CREATE TABLE `biz_handovers_tasks` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `handler_id` VARCHAR(191) NULL,
  `due_date` DATE NULL,
  `status` VARCHAR(191) NULL,
  `result` TEXT NULL,
  `completed_at` DATETIME(3) NULL,
  `completed_by` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_handovers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：入离职行政交接／交接任务；所属表：biz_handovers';

-- biz_handovers.tasks.files
CREATE TABLE `biz_handovers_tasks_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_handovers_tasks` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：入离职行政交接／交接任务／附件信息；所属表：biz_handovers_tasks';

-- oa_training
CREATE TABLE `oa_training` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `end_at` TEXT NULL,
  `score` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `start_at` TEXT NULL,
  `summary` TEXT NULL,
  `trainer` TEXT NULL,
  `location` TEXT NULL,
  `revision` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `materials_legacy_text` TEXT NULL,
  `objective` TEXT NULL,
  `participants_legacy_text` TEXT NULL,
  `_sample_batch` TEXT NULL,
  `assessment_type` TEXT NULL,
  `actual_started_at` DATETIME(3) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训管理：培训计划主表';

-- oa_training.materials
CREATE TABLE `oa_training_materials` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `mime_type` VARCHAR(255) NULL,
  `uploaded_at` DATETIME(3) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_training` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训管理：培训计划／材料信息；所属表：oa_training';

-- oa_training.participants
CREATE TABLE `oa_training_participants` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `department` TEXT NULL,
  `attendance` TEXT NULL,
  `score` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_training` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训管理：培训计划／培训参加人员；所属表：oa_training';

-- oa_training.examConfig
CREATE TABLE `oa_training_exam_config` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `paper_id` VARCHAR(191) NULL,
  `pass_score` DECIMAL(24,6) NULL,
  `window_hours` DECIMAL(24,6) NULL,
  `duration_minutes` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_training` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训管理：培训计划／考试配置；所属表：oa_training';

-- biz_assets
CREATE TABLE `biz_assets` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `code` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `category` VARCHAR(191) NULL,
  `holder_id` VARCHAR(191) NULL,
  `location` TEXT NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NULL,
  `purchase_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `custodian_id` VARCHAR(191) NULL,
  `return_due_date` DATE NULL,
  `last_count_at` DATETIME(3) NULL,
  `last_count_result` TEXT NULL,
  `before_repair` TEXT NULL,
  `serial_number` TEXT NULL,
  `warranty_date` DATE NULL,
  `created_by` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：资产管理主表';

-- biz_assets.files
CREATE TABLE `biz_assets_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_assets` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：资产管理／附件信息；所属表：biz_assets';

-- biz_assets.history
CREATE TABLE `biz_assets_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_assets` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：资产管理／操作历史；所属表：biz_assets';

-- biz_assets.memberIds
CREATE TABLE `biz_assets_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_assets` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：资产管理／参与成员；所属表：biz_assets';

-- fin_journal
CREATE TABLE `fin_journal` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `date` DATE NULL,
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `number` TEXT NULL,
  `status` VARCHAR(191) NULL,
  `opening` TEXT NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `source_id` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `updated_at` DATETIME(3) NULL,
  `seed_source` TEXT NULL,
  `request_id` VARCHAR(191) NULL,
  `approver_id` VARCHAR(191) NULL,
  `request_hash` TEXT NULL,
  `closing_transfer` TINYINT(1) NULL,
  `payroll_source` TINYINT(1) NULL,
  `reversal_journal_id` VARCHAR(191) NULL,
  CHECK (`closing_transfer` IS NULL OR `closing_transfer` IN (0,1)),
  CHECK (`payroll_source` IS NULL OR `payroll_source` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：会计凭证主表';

-- fin_journal.lines
CREATE TABLE `fin_journal_lines` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `debit` DECIMAL(24,6) NULL,
  `bill_id` VARCHAR(191) NULL,
  `credit` DECIMAL(24,6) NULL,
  `subject` TEXT NULL,
  `partner_id` VARCHAR(191) NULL,
  `cashflow` TEXT NULL,
  `account_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_journal` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：会计凭证／借贷分录；所属表：fin_journal';

-- fin_journal.history
CREATE TABLE `fin_journal_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `actor_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_journal` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：会计凭证／操作历史；所属表：fin_journal';

-- fin_journal.files
CREATE TABLE `fin_journal_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_journal` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：会计凭证／附件信息；所属表：fin_journal';

-- fin_journal.notesLog
CREATE TABLE `fin_journal_notes_log` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_journal` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：会计凭证／备注记录；所属表：fin_journal';

-- oa_performance_standard
CREATE TABLE `oa_performance_standard` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `goal` TEXT NULL,
  `name` VARCHAR(255) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `position` TEXT NULL,
  `revision` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `updated_at` DATETIME(3) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='绩效管理：考核标准主表';

-- oa_performance_standard.indicators
CREATE TABLE `oa_performance_standard_indicators` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `target` TEXT NULL,
  `weight` DECIMAL(24,6) NULL,
  `score` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_performance_standard` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='绩效管理：考核标准／考核指标；所属表：oa_performance_standard';

-- oa_performance_standard.ratingRules
CREATE TABLE `oa_performance_standard_rating_rules` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `a` DECIMAL(24,6) NULL,
  `b` DECIMAL(24,6) NULL,
  `c` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_performance_standard` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='绩效管理：考核标准／评级规则；所属表：oa_performance_standard';

-- biz_rooms
CREATE TABLE `biz_rooms` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `code` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `capacity` DECIMAL(24,6) NULL,
  `location` TEXT NULL,
  `open_time` TEXT NULL,
  `tenant_id` VARCHAR(191) NULL,
  `close_time` TEXT NULL,
  `created_at` DATETIME(3) NULL,
  `equipment` TEXT NULL,
  `updated_at` DATETIME(3) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `created_by` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：会议室资源主表';

-- biz_rooms.files
CREATE TABLE `biz_rooms_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_rooms` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：会议室资源／附件信息；所属表：biz_rooms';

-- biz_rooms.history
CREATE TABLE `biz_rooms_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_rooms` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：会议室资源／操作历史；所属表：biz_rooms';

-- biz_rooms.memberIds
CREATE TABLE `biz_rooms_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_rooms` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：会议室资源／参与成员；所属表：biz_rooms';

-- payroll_profile
CREATE TABLE `payroll_profile` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tax` DECIMAL(24,6) NULL,
  `name` VARCHAR(255) NULL,
  `note` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `grade_id` BIGINT UNSIGNED NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `revision` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `allowance` DECIMAL(24,6) NULL,
  `grade_code` TEXT NULL,
  `grade_name` TEXT NULL,
  `updated_at` DATETIME(3) NULL,
  `base_salary` DECIMAL(24,6) NULL,
  `employee_id` BIGINT UNSIGNED NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `standard_id` VARCHAR(191) NULL,
  `housing_fund` DECIMAL(24,6) NULL,
  `effective_month` TEXT NULL,
  `performance_base` DECIMAL(24,6) NULL,
  `social_insurance` DECIMAL(24,6) NULL,
  `standard_revision` DECIMAL(24,6) NULL,
  `change_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`employee_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：员工定薪档案主表';

-- payroll_profile.history
CREATE TABLE `payroll_profile_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `note` TEXT NULL,
  `time` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_profile` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：员工定薪档案／操作历史；所属表：payroll_profile';

-- payroll_profile.versions
CREATE TABLE `payroll_profile_versions` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `effective_month` TEXT NULL,
  `base_salary` DECIMAL(24,6) NULL,
  `allowance` DECIMAL(24,6) NULL,
  `performance_base` DECIMAL(24,6) NULL,
  `social_insurance` DECIMAL(24,6) NULL,
  `housing_fund` DECIMAL(24,6) NULL,
  `tax` DECIMAL(24,6) NULL,
  `note` TEXT NULL,
  `updated_at` DATETIME(3) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_profile` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：员工定薪档案／生效版本；所属表：payroll_profile';

-- biz_suppliers
CREATE TABLE `biz_suppliers` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `code` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `phone` VARCHAR(255) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `address` TEXT NULL,
  `contact` TEXT NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `category` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `payment_terms` TEXT NULL,
  `created_by` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：供应商档案主表';

-- biz_suppliers.files
CREATE TABLE `biz_suppliers_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_suppliers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：供应商档案／附件信息；所属表：biz_suppliers';

-- biz_suppliers.history
CREATE TABLE `biz_suppliers_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_suppliers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：供应商档案／操作历史；所属表：biz_suppliers';

-- biz_suppliers.memberIds
CREATE TABLE `biz_suppliers_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_suppliers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：供应商档案／参与成员；所属表：biz_suppliers';

-- fin_statement
CREATE TABLE `fin_statement` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `date` DATE NULL,
  `name` VARCHAR(255) NULL,
  `amount` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `account_id` BIGINT UNSIGNED NULL,
  `direction` TEXT NULL,
  `payment_id` VARCHAR(191) NULL,
  `reference` TEXT NULL,
  `request_id` VARCHAR(191) NULL,
  `updated_at` DATETIME(3) NULL,
  `seed_source` TEXT NULL,
  `request_hash` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：银行流水与对账主表';

-- fin_statement.history
CREATE TABLE `fin_statement_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `actor_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_statement` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：银行流水与对账／操作历史；所属表：fin_statement';

-- fin_statement.notesLog
CREATE TABLE `fin_statement_notes_log` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_statement` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：银行流水与对账／备注记录；所属表：fin_statement';

-- training_attempt
CREATE TABLE `training_attempt` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `score` DECIMAL(24,6) NULL,
  `exam_id` BIGINT UNSIGNED NULL,
  `passed` TINYINT(1) NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `deadline` DATETIME(3) NULL,
  `revision` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `auto_score` DECIMAL(24,6) NULL,
  `started_at` DATETIME(3) NULL,
  `department` TEXT NULL,
  `employee_id` BIGINT UNSIGNED NULL,
  `training_id` BIGINT UNSIGNED NULL,
  `submitted_at` DATETIME(3) NULL,
  `_sample_batch` TEXT NULL,
  `employee_name` TEXT NULL,
  `grading_status` TEXT NULL,
  `reviewed_at` DATETIME(3) NULL,
  `reviewer_id` VARCHAR(191) NULL,
  `reviewer_name` TEXT NULL,
  CHECK (`passed` IS NULL OR `passed` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`employee_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：考生答卷与成绩主表';

-- training_attempt.answers
CREATE TABLE `training_attempt_answers` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  `question_id` VARCHAR(191) NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  UNIQUE KEY (`parent_key`, `sort_order`),
  UNIQUE KEY (parent_key, `question_id`),
  FOREIGN KEY (parent_key) REFERENCES `training_attempt` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：考生答卷与成绩／考生作答；所属表：training_attempt';

-- training_attempt.answers.value
CREATE TABLE `training_attempt_answers_value` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `value` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `training_attempt_answers` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：考生答卷与成绩／考生作答／作答选项值；所属表：training_attempt_answers';

-- training_attempt.details
CREATE TABLE `training_attempt_details` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `score` DECIMAL(24,6) NULL,
  `question_id` VARCHAR(191) NULL,
  `needs_review` TINYINT(1) NULL,
  CHECK (`needs_review` IS NULL OR `needs_review` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `training_attempt` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：考生答卷与成绩／逐题评分明细；所属表：training_attempt';

-- training_attempt.reviews
CREATE TABLE `training_attempt_reviews` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `score` DECIMAL(24,6) NULL,
  `comment` TEXT NULL,
  `question_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `training_attempt` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：考生答卷与成绩／阅卷记录；所属表：training_attempt';

-- fin_partner
CREATE TABLE `fin_partner` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `tax_id` VARCHAR(191) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `contact` TEXT NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `bank_name` TEXT NULL,
  `category` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `request_id` VARCHAR(191) NULL,
  `updated_at` DATETIME(3) NULL,
  `bank_number` TEXT NULL,
  `seed_source` TEXT NULL,
  `request_hash` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：往来单位主表';

-- fin_partner.history
CREATE TABLE `fin_partner_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `actor_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_partner` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：往来单位／操作历史；所属表：fin_partner';

-- biz_sealregister
CREATE TABLE `biz_sealregister` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `code` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `category` VARCHAR(191) NULL,
  `location` TEXT NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `custodian_id` VARCHAR(191) NULL,
  `created_by` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：印章台账主表';

-- biz_sealregister.files
CREATE TABLE `biz_sealregister_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_sealregister` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：印章台账／附件信息；所属表：biz_sealregister';

-- biz_sealregister.history
CREATE TABLE `biz_sealregister_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_sealregister` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：印章台账／操作历史；所属表：biz_sealregister';

-- biz_sealregister.memberIds
CREATE TABLE `biz_sealregister_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_sealregister` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：印章台账／参与成员；所属表：biz_sealregister';

-- fin_bill
CREATE TABLE `fin_bill` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `date` DATE NULL,
  `kind` TEXT NULL,
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `due_date` DATE NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `project` TEXT NULL,
  `subject` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `budget_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `advance_id` VARCHAR(191) NULL,
  `journal_id` VARCHAR(191) NULL,
  `partner_id` BIGINT UNSIGNED NULL,
  `request_id` VARCHAR(191) NULL,
  `tax_amount` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `approver_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `request_hash` TEXT NULL,
  `reviewer_id` VARCHAR(191) NULL,
  `offset` DECIMAL(24,6) NULL,
  `source_id` VARCHAR(191) NULL,
  `office_plan_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `receipt_number` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：应收应付单据主表';

-- fin_bill.files
CREATE TABLE `fin_bill_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_bill` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：应收应付单据／附件信息；所属表：fin_bill';

-- fin_bill.history
CREATE TABLE `fin_bill_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `actor_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_bill` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：应收应付单据／操作历史；所属表：fin_bill';

-- fin_bill.notesLog
CREATE TABLE `fin_bill_notes_log` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_bill` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：应收应付单据／备注记录；所属表：fin_bill';

-- fin_bill.items
CREATE TABLE `fin_bill_items` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `date` DATE NULL,
  `amount` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_bill` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：应收应付单据／项目明细；所属表：fin_bill';

-- training_paper
CREATE TABLE `training_paper` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `revision` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `_sample_batch` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：试卷主表';

-- training_paper.questions
CREATE TABLE `training_paper_questions` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `kind` TEXT NULL,
  `title` VARCHAR(255) NULL,
  `points` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `training_paper` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：试卷／试题；所属表：training_paper';

-- training_paper.questions.answers
CREATE TABLE `training_paper_questions_answers` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `answer_text` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `training_paper_questions` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：试卷／试题／参考答案；所属表：training_paper_questions';

-- training_paper.questions.options
CREATE TABLE `training_paper_questions_options` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `text` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `training_paper_questions` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训考试：试卷／试题／题目选项；所属表：training_paper_questions';

-- payroll_batch
CREATE TABLE `payroll_batch` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `period` TEXT NULL,
  `status` VARCHAR(191) NULL,
  `seed_key` TEXT NULL,
  `revision` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `updated_at` DATETIME(3) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `last_edited_by` TEXT NULL,
  `reviewer_id` VARCHAR(191) NULL,
  `submitted_at` DATETIME(3) NULL,
  `submitted_by` TEXT NULL,
  `review_note` TEXT NULL,
  `reviewed_at` DATETIME(3) NULL,
  `reviewed_by` TEXT NULL,
  `published_at` DATETIME(3) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次主表';

-- payroll_batch.lines
CREATE TABLE `payroll_batch_lines` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `tax` DECIMAL(24,6) NULL,
  `name` VARCHAR(255) NULL,
  `type` VARCHAR(191) NULL,
  `bonus` DECIMAL(24,6) NULL,
  `dept_id` VARCHAR(191) NULL,
  `net_pay` DECIMAL(24,6) NULL,
  `period` TEXT NULL,
  `checked` TINYINT(1) NULL,
  `owner_id` VARCHAR(191) NULL,
  `gross_pay` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `allowance` DECIMAL(24,6) NULL,
  `check_note` TEXT NULL,
  `checked_at` DATETIME(3) NULL,
  `checked_by` TEXT NULL,
  `deduction` DECIMAL(24,6) NULL,
  `profile_id` VARCHAR(191) NULL,
  `adjustment` DECIMAL(24,6) NULL,
  `base_salary` DECIMAL(24,6) NULL,
  `department` TEXT NULL,
  `employee_id` VARCHAR(191) NULL,
  `housing_fund` DECIMAL(24,6) NULL,
  `profile_month` TEXT NULL,
  `adjustment_note` TEXT NULL,
  `performance_base` DECIMAL(24,6) NULL,
  `profile_revision` DECIMAL(24,6) NULL,
  `social_insurance` DECIMAL(24,6) NULL,
  CHECK (`checked` IS NULL OR `checked` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_batch` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次／员工工资明细；所属表：payroll_batch';

-- payroll_batch.lines.source
CREATE TABLE `payroll_batch_lines_source` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `captured_at` DATETIME(3) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_batch_lines` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次／员工工资明细／核算来源快照；所属表：payroll_batch_lines';

-- payroll_batch.lines.source.leaves
CREATE TABLE `payroll_batch_lines_source_leaves` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `type` VARCHAR(191) NULL,
  `end_at` TEXT NULL,
  `start_at` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_batch_lines_source` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次／员工工资明细／核算来源快照／请假核算依据；所属表：payroll_batch_lines_source';

-- payroll_batch.lines.source.warnings
CREATE TABLE `payroll_batch_lines_source_warnings` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `value` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_batch_lines_source` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次／员工工资明细／核算来源快照／核算提示；所属表：payroll_batch_lines_source';

-- payroll_batch.lines.source.attendance
CREATE TABLE `payroll_batch_lines_source_attendance` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `date` DATE NULL,
  `status` VARCHAR(191) NULL,
  `check_in` TEXT NULL,
  `check_out` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_batch_lines_source` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次／员工工资明细／核算来源快照／考勤核算依据；所属表：payroll_batch_lines_source';

-- payroll_batch.lines.source.performance
CREATE TABLE `payroll_batch_lines_source_performance` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `score` DECIMAL(24,6) NULL,
  `period` TEXT NULL,
  `rating` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_batch_lines_source` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次／员工工资明细／核算来源快照／绩效核算依据；所属表：payroll_batch_lines_source';

-- payroll_batch.lines.payment
CREATE TABLE `payroll_batch_lines_payment` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `note` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `paid_at` DATE NULL,
  `status` VARCHAR(191) NULL,
  `receipt_no` TEXT NULL,
  `recorded_at` DATETIME(3) NULL,
  `recorded_by` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_batch_lines` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次／员工工资明细／发放信息；所属表：payroll_batch_lines';

-- payroll_batch.lines.payment.materials
CREATE TABLE `payroll_batch_lines_payment_materials` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `mime_type` VARCHAR(255) NULL,
  `uploaded_at` DATETIME(3) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_batch_lines_payment` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次／员工工资明细／发放信息／材料信息；所属表：payroll_batch_lines_payment';

-- payroll_batch.lines.paymentHistory
CREATE TABLE `payroll_batch_lines_payment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `note` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `paid_at` DATE NULL,
  `status` VARCHAR(191) NULL,
  `receipt_no` TEXT NULL,
  `recorded_at` DATETIME(3) NULL,
  `recorded_by` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_batch_lines` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次／员工工资明细／发放历史；所属表：payroll_batch_lines';

-- payroll_batch.lines.paymentHistory.materials
CREATE TABLE `payroll_batch_lines_payment_history_materials` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `mime_type` VARCHAR(255) NULL,
  `uploaded_at` DATETIME(3) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_batch_lines_payment_history` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次／员工工资明细／发放历史／材料信息；所属表：payroll_batch_lines_payment_history';

-- payroll_batch.history
CREATE TABLE `payroll_batch_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `note` TEXT NULL,
  `time` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_batch` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次／操作历史；所属表：payroll_batch';

-- payroll_batch.editorIds
CREATE TABLE `payroll_batch_editor_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `payroll_batch` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='薪资管理：工资核算与发放批次／可编辑人员；所属表：payroll_batch';

-- biz_purchases
CREATE TABLE `biz_purchases` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `stage` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `buyer_id` VARCHAR(191) NULL,
  `due_date` DATE NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NULL,
  `comparison` TEXT NULL,
  `reviewed_by` TEXT NULL,
  `reviewer_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `supplier_id` VARCHAR(191) NULL,
  `created_by` TEXT NULL,
  `supplier` TEXT NULL,
  `reference` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：采购管理主表';

-- biz_purchases.files
CREATE TABLE `biz_purchases_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_purchases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：采购管理／附件信息；所属表：biz_purchases';

-- biz_purchases.items
CREATE TABLE `biz_purchases_items` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `price` DECIMAL(24,6) NULL,
  `total` DECIMAL(24,6) NULL,
  `quantity` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_purchases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：采购管理／项目明细；所属表：biz_purchases';

-- biz_purchases.history
CREATE TABLE `biz_purchases_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_purchases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：采购管理／操作历史；所属表：biz_purchases';

-- biz_purchases.memberIds
CREATE TABLE `biz_purchases_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_purchases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：采购管理／参与成员；所属表：biz_purchases';

-- biz_meetings
CREATE TABLE `biz_meetings` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `end_at` TEXT NULL,
  `notes` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `room_id` VARCHAR(191) NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `start_at` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `attendee_count` DECIMAL(24,6) NULL,
  `room` TEXT NULL,
  `created_by` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：会议预约主表';

-- biz_meetings.files
CREATE TABLE `biz_meetings_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_meetings` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：会议预约／附件信息；所属表：biz_meetings';

-- biz_meetings.history
CREATE TABLE `biz_meetings_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_meetings` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：会议预约／操作历史；所属表：biz_meetings';

-- biz_meetings.memberIds
CREATE TABLE `biz_meetings_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_meetings` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：会议预约／参与成员；所属表：biz_meetings';

-- training_report
CREATE TABLE `training_report` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `owner_id` BIGINT UNSIGNED NULL,
  `revision` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `updated_at` DATETIME(3) NULL,
  `employee_id` BIGINT UNSIGNED NULL,
  `training_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`employee_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训管理：员工培训报告主表';

-- training_report.files
CREATE TABLE `training_report_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `mime_type` VARCHAR(255) NULL,
  `uploaded_at` DATETIME(3) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `training_report` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='培训管理：员工培训报告／附件信息；所属表：training_report';

-- fin_account
CREATE TABLE `fin_account` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `subject` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `bank_name` TEXT NULL,
  `tenant_id` VARCHAR(191) NULL,
  `request_id` VARCHAR(191) NULL,
  `updated_at` DATETIME(3) NULL,
  `bank_number` TEXT NULL,
  `seed_source` TEXT NULL,
  `request_hash` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：资金账户主表';

-- fin_account.history
CREATE TABLE `fin_account_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `actor_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_account` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：资金账户／操作历史；所属表：fin_account';

-- fin_budget
CREATE TABLE `fin_budget` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `end_date` DATE NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `category` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `request_id` VARCHAR(191) NULL,
  `start_date` DATE NULL,
  `updated_at` DATETIME(3) NULL,
  `approver_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `request_hash` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：费用预算主表';

-- fin_budget.history
CREATE TABLE `fin_budget_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `actor_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_budget` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：费用预算／操作历史；所属表：fin_budget';

-- fin_budget.notesLog
CREATE TABLE `fin_budget_notes_log` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_budget` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：费用预算／备注记录；所属表：fin_budget';

-- fin_budget.adjustments
CREATE TABLE `fin_budget_adjustments` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `before` DECIMAL(24,6) NULL,
  `after` DECIMAL(24,6) NULL,
  `actor_id` VARCHAR(191) NULL,
  `note` TEXT NULL,
  `at` DATETIME(3) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_budget` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：费用预算／调整记录；所属表：fin_budget';

-- fin_payment
CREATE TABLE `fin_payment` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `date` DATE NULL,
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `cashflow` TEXT NULL,
  `tenant_id` VARCHAR(191) NULL,
  `account_id` BIGINT UNSIGNED NULL,
  `direction` TEXT NULL,
  `journal_id` VARCHAR(191) NULL,
  `partner_id` BIGINT UNSIGNED NULL,
  `reference` TEXT NULL,
  `request_id` VARCHAR(191) NULL,
  `updated_at` DATETIME(3) NULL,
  `approver_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `request_hash` TEXT NULL,
  `refund_of` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：收付款与核销主表';

-- fin_payment.files
CREATE TABLE `fin_payment_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_payment` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：收付款与核销／附件信息；所属表：fin_payment';

-- fin_payment.history
CREATE TABLE `fin_payment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `actor_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_payment` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：收付款与核销／操作历史；所属表：fin_payment';

-- fin_payment.notesLog
CREATE TABLE `fin_payment_notes_log` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_payment` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：收付款与核销／备注记录；所属表：fin_payment';

-- fin_payment.allocations
CREATE TABLE `fin_payment_allocations` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `amount` DECIMAL(24,6) NULL,
  `bill_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_payment` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：收付款与核销／核销分配；所属表：fin_payment';

-- fin_payment.partnerSnapshot
CREATE TABLE `fin_payment_partner_snapshot` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `bank_name` TEXT NULL,
  `bank_number` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_payment` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：收付款与核销／往来单位快照；所属表：fin_payment';

-- oa_contract
CREATE TABLE `oa_contract` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `end_date` DATE NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `remind_at` DATE NULL,
  `tenant_id` VARCHAR(191) NULL,
  `start_date` DATE NULL,
  `contract_no` TEXT NULL,
  `employee_id` BIGINT UNSIGNED NULL,
  `contract_type` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`employee_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：员工合同与证照主表';

-- biz_services
CREATE TABLE `biz_services` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `due_date` DATE NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `category` VARCHAR(191) NULL,
  `priority` TEXT NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `result` TEXT NULL,
  `handler_id` VARCHAR(191) NULL,
  `asset_id` VARCHAR(191) NULL,
  `created_by` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：办公服务主表';

-- biz_services.files
CREATE TABLE `biz_services_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_services` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：办公服务／附件信息；所属表：biz_services';

-- biz_services.history
CREATE TABLE `biz_services_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_services` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：办公服务／操作历史；所属表：biz_services';

-- biz_services.memberIds
CREATE TABLE `biz_services_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_services` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：办公服务／参与成员；所属表：biz_services';

-- biz_officecontracts
CREATE TABLE `biz_officecontracts` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `code` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `end_date` DATE NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `category` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `handler_id` VARCHAR(191) NULL,
  `start_date` DATE NULL,
  `updated_at` DATETIME(3) NULL,
  `remind_days` DECIMAL(24,6) NULL,
  `reviewer_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `supplier_id` VARCHAR(191) NULL,
  `reviewed_by` TEXT NULL,
  `renewal_of` TEXT NULL,
  `created_by` TEXT NULL,
  `days_remaining` DECIMAL(24,6) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：行政合同主表';

-- biz_officecontracts.files
CREATE TABLE `biz_officecontracts_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `mime_type` VARCHAR(255) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_officecontracts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：行政合同／附件信息；所属表：biz_officecontracts';

-- biz_officecontracts.history
CREATE TABLE `biz_officecontracts_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_officecontracts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：行政合同／操作历史；所属表：biz_officecontracts';

-- biz_officecontracts.memberIds
CREATE TABLE `biz_officecontracts_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_officecontracts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：行政合同／参与成员；所属表：biz_officecontracts';

-- biz_officecontracts.paymentPlans
CREATE TABLE `biz_officecontracts_payment_plans` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `amount` DECIMAL(24,6) NULL,
  `due_date` DATE NULL,
  `handler_id` VARCHAR(191) NULL,
  `status` VARCHAR(191) NULL,
  `at` DATETIME(3) NULL,
  `result` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_officecontracts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：行政合同／付款计划；所属表：biz_officecontracts';

-- biz_officecontracts.paymentPlans.files
CREATE TABLE `biz_officecontracts_payment_plans_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `mime_type` VARCHAR(255) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_officecontracts_payment_plans` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：行政合同／付款计划／附件信息；所属表：biz_officecontracts_payment_plans';

-- oa_performance
CREATE TABLE `oa_performance` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `goal` TEXT NULL,
  `name` VARCHAR(255) NULL,
  `score` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `period` TEXT NULL,
  `rating` TEXT NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `reviewer` TEXT NULL,
  `revision` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `employee_id` BIGINT UNSIGNED NULL,
  `reviewer_id` VARCHAR(191) NULL,
  `standard_id` VARCHAR(191) NULL,
  `confirmed_at` DATETIME(3) NULL,
  `submitted_at` DATETIME(3) NULL,
  `standard_name` TEXT NULL,
  `review_comment` TEXT NULL,
  `standard_version` DECIMAL(24,6) NULL,
  `confirmation_note` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`employee_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='绩效管理：员工考核主表';

-- oa_performance.indicators
CREATE TABLE `oa_performance_indicators` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `target` TEXT NULL,
  `weight` DECIMAL(24,6) NULL,
  `score` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_performance` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='绩效管理：员工考核／考核指标；所属表：oa_performance';

-- oa_performance.ratingRules
CREATE TABLE `oa_performance_rating_rules` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `a` DECIMAL(24,6) NULL,
  `b` DECIMAL(24,6) NULL,
  `c` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_performance` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='绩效管理：员工考核／评级规则；所属表：oa_performance';

-- oa_performance.legacySnapshot
CREATE TABLE `oa_performance_legacy_snapshot` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `type` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` VARCHAR(191) NULL,
  `dept_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `period` TEXT NULL,
  `goal` TEXT NULL,
  `score` DECIMAL(24,6) NULL,
  `rating` TEXT NULL,
  `reviewer` TEXT NULL,
  `status` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_performance` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='绩效管理：员工考核／历史数据快照；所属表：oa_performance';

-- biz_payments
CREATE TABLE `biz_payments` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `due_date` DATE NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `direction` TEXT NULL,
  `updated_at` DATETIME(3) NULL,
  `purchase_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `counterparty` TEXT NULL,
  `reference` TEXT NULL,
  `created_by` TEXT NULL,
  `contract_id` VARCHAR(191) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：收付款管理主表';

-- biz_payments.files
CREATE TABLE `biz_payments_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_payments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：收付款管理／附件信息；所属表：biz_payments';

-- biz_payments.history
CREATE TABLE `biz_payments_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_payments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：收付款管理／操作历史；所属表：biz_payments';

-- biz_payments.memberIds
CREATE TABLE `biz_payments_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_payments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：收付款管理／参与成员；所属表：biz_payments';

-- biz_officedocuments
CREATE TABLE `biz_officedocuments` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `code` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `edition` TEXT NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `category` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `start_date` DATE NULL,
  `updated_at` DATETIME(3) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `previous_id` VARCHAR(191) NULL,
  `published_at` DATETIME(3) NULL,
  `end_date` DATE NULL,
  `legacy_resource_id` VARCHAR(191) NULL,
  `created_by` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：制度与文件主表';

-- biz_officedocuments.files
CREATE TABLE `biz_officedocuments_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_officedocuments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：制度与文件／附件信息；所属表：biz_officedocuments';

-- biz_officedocuments.history
CREATE TABLE `biz_officedocuments_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_officedocuments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：制度与文件／操作历史；所属表：biz_officedocuments';

-- biz_officedocuments.memberIds
CREATE TABLE `biz_officedocuments_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_officedocuments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：制度与文件／参与成员；所属表：biz_officedocuments';

-- biz_seals
CREATE TABLE `biz_seals` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `seal_id` VARCHAR(191) NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `purpose` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `category` VARCHAR(191) NULL,
  `document` TEXT NULL,
  `quantity` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NULL,
  `reviewed_by` TEXT NULL,
  `reviewer_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `reference` TEXT NULL,
  `borrower_id` VARCHAR(191) NULL,
  `return_date` DATE NULL,
  `contract_id` VARCHAR(191) NULL,
  `created_by` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：用印管理主表';

-- biz_seals.files
CREATE TABLE `biz_seals_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_seals` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：用印管理／附件信息；所属表：biz_seals';

-- biz_seals.history
CREATE TABLE `biz_seals_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_seals` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：用印管理／操作历史；所属表：biz_seals';

-- biz_seals.memberIds
CREATE TABLE `biz_seals_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_seals` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：用印管理／参与成员；所属表：biz_seals';

-- fin_period
CREATE TABLE `fin_period` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `month` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `request_id` VARCHAR(191) NULL,
  `updated_at` DATETIME(3) NULL,
  `seed_source` TEXT NULL,
  `request_hash` TEXT NULL,
  `closing_journal_id` VARCHAR(191) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：会计期间与结账主表';

-- fin_period.history
CREATE TABLE `fin_period_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `actor_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_period` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：会计期间与结账／操作历史；所属表：fin_period';

-- fin_period.notesLog
CREATE TABLE `fin_period_notes_log` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_period` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：会计期间与结账／备注记录；所属表：fin_period';

-- employee_change
CREATE TABLE `employee_change` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `error` TEXT NULL,
  `reason` TEXT NULL,
  `status` VARCHAR(191) NULL,
  `revision` DECIMAL(24,6) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `updated_at` DATETIME(3) NULL,
  `change_type` TEXT NULL,
  `employee_id` BIGINT UNSIGNED NULL,
  `employee_no` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `effective_date` DATE NULL,
  `submitted_by` TEXT NULL,
  `applied_at` DATETIME(3) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`employee_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：员工异动申请主表';

-- employee_change.after
CREATE TABLE `employee_change_after` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `dept_id` VARCHAR(191) NULL,
  `status` VARCHAR(191) NULL,
  `grade_id` VARCHAR(191) NULL,
  `owner_id` VARCHAR(191) NULL,
  `position` TEXT NULL,
  `grade_code` TEXT NULL,
  `department` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `employee_change` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：员工异动申请／变更后快照；所属表：employee_change';

-- employee_change.before
CREATE TABLE `employee_change_before` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `dept_id` VARCHAR(191) NULL,
  `status` VARCHAR(191) NULL,
  `grade_id` VARCHAR(191) NULL,
  `owner_id` VARCHAR(191) NULL,
  `position` TEXT NULL,
  `grade_code` TEXT NULL,
  `department` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `employee_change` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：员工异动申请／变更前快照；所属表：employee_change';

-- employee_change.history
CREATE TABLE `employee_change_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `time` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `employee_change` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：员工异动申请／操作历史；所属表：employee_change';

-- employee_change.salaryAfter
CREATE TABLE `employee_change_salary_after` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `tax` DECIMAL(24,6) NULL,
  `allowance` DECIMAL(24,6) NULL,
  `base_salary` DECIMAL(24,6) NULL,
  `housing_fund` DECIMAL(24,6) NULL,
  `performance_base` DECIMAL(24,6) NULL,
  `social_insurance` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `employee_change` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：员工异动申请／异动后薪资快照；所属表：employee_change';

-- employee_change.salaryBefore
CREATE TABLE `employee_change_salary_before` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `tax` DECIMAL(24,6) NULL,
  `revision` DECIMAL(24,6) NULL,
  `allowance` DECIMAL(24,6) NULL,
  `base_salary` DECIMAL(24,6) NULL,
  `housing_fund` DECIMAL(24,6) NULL,
  `effective_month` TEXT NULL,
  `performance_base` DECIMAL(24,6) NULL,
  `social_insurance` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `employee_change` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：员工异动申请／异动前薪资快照；所属表：employee_change';

-- fin_subject
CREATE TABLE `fin_subject` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `code` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `version` DECIMAL(24,6) NULL,
  `category` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `direction` TEXT NULL,
  `request_id` VARCHAR(191) NULL,
  `request_hash` TEXT NULL,
  `updated_at` DATETIME(3) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务核算：会计科目主表';

-- oa_job_grade
CREATE TABLE `oa_job_grade` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `code` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `category` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `salary_band` TEXT NULL,
  `requirements` TEXT NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：岗位职级主表';

-- oa_notice
CREATE TABLE `oa_notice` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `content` TEXT NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `category` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `materials_legacy_text` TEXT NULL,
  `publish_at` TEXT NULL,
  `audience_type` TEXT NULL,
  `office_document_id` VARCHAR(191) NULL,
  `document_edition` TEXT NULL,
  `acknowledgement_required` TINYINT(1) NULL,
  CHECK (`acknowledgement_required` IS NULL OR `acknowledgement_required` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：通知公告主表';

-- oa_notice.materials
CREATE TABLE `oa_notice_materials` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `mime_type` VARCHAR(255) NULL,
  `uploaded_at` DATETIME(3) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_notice` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：通知公告／材料信息；所属表：oa_notice';

-- oa_notice.audienceIds
CREATE TABLE `oa_notice_audience_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_notice` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：通知公告／接收人员；所属表：oa_notice';

-- oa_offboarding
CREATE TABLE `oa_offboarding` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `reason` TEXT NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `last_date` DATE NULL,
  `tenant_id` VARCHAR(191) NULL,
  `clearance` TEXT NULL,
  `handover_to` TEXT NULL,
  `admin_handover_status` TEXT NULL,
  `admin_handover_id` VARCHAR(191) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：离职办理主表';

-- oa_onboarding
CREATE TABLE `oa_onboarding` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `mentor` TEXT NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `position` TEXT NULL,
  `tenant_id` VARCHAR(191) NULL,
  `materials` TEXT NULL,
  `start_date` DATE NULL,
  `admin_handover_id` VARCHAR(191) NULL,
  `admin_handover_status` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：入职办理主表';

-- oa_organization
CREATE TABLE `oa_organization` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `manager` TEXT NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `parent_id` VARCHAR(191) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `headcount` DECIMAL(24,6) NULL,
  `description` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：组织编制与负责人主表';

-- oa_payroll
CREATE TABLE `oa_payroll` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tax` DECIMAL(24,6) NULL,
  `name` VARCHAR(255) NULL,
  `bonus` DECIMAL(24,6) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `net_pay` DECIMAL(24,6) NULL,
  `period` TEXT NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `tenant_id` VARCHAR(191) NULL,
  `deduction` DECIMAL(24,6) NULL,
  `base_salary` DECIMAL(24,6) NULL,
  `social_insurance` DECIMAL(24,6) NULL,
  `allowance` DECIMAL(24,6) NULL,
  `performance_base` DECIMAL(24,6) NULL,
  `housing_fund` DECIMAL(24,6) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：薪酬福利记录主表';

-- oa_recruitment
CREATE TABLE `oa_recruitment` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `email` VARCHAR(255) NULL,
  `phone` VARCHAR(255) NULL,
  `stage` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `source` TEXT NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `feedback` TEXT NULL,
  `position` TEXT NULL,
  `tenant_id` VARCHAR(191) NULL,
  `interviewer` TEXT NULL,
  `scheduled_at` TEXT NULL,
  `employee_id` BIGINT UNSIGNED NULL,
  `admin_handover_status` TEXT NULL,
  `admin_handover_id` VARCHAR(191) NULL,
  `status` VARCHAR(191) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`employee_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：招聘记录主表';

-- oa_report
CREATE TABLE `oa_report` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `value` TEXT NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `metric` TEXT NULL,
  `period` TEXT NULL,
  `status` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `tenant_id` VARCHAR(191) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：报表记录（历史兼容）主表';

-- oa_self_service
CREATE TABLE `oa_self_service` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `content` TEXT NULL,
  `handler` TEXT NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `tenant_id` VARCHAR(191) NULL,
  `request_type` TEXT NULL,
  `submitted_at` TEXT NULL,
  `applicant` TEXT NULL,
  `revision` DECIMAL(24,6) NULL,
  `result` TEXT NULL,
  `handled_at` DATETIME(3) NULL,
  `handler_id` VARCHAR(191) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：员工自助申请主表';

-- oa_self_service.history
CREATE TABLE `oa_self_service_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `action` TEXT NULL,
  `name` VARCHAR(255) NULL,
  `time` DATETIME(3) NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_self_service` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：员工自助申请／操作历史；所属表：oa_self_service';

-- oa_self_service.materials
CREATE TABLE `oa_self_service_materials` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `mime_type` VARCHAR(255) NULL,
  `uploaded_at` DATETIME(3) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_self_service` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：员工自助申请／材料信息；所属表：oa_self_service';

-- oa_self_service.resultMaterials
CREATE TABLE `oa_self_service_result_materials` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `mime_type` VARCHAR(255) NULL,
  `uploaded_at` DATETIME(3) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `oa_self_service` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='人事管理：员工自助申请／办理结果材料；所属表：oa_self_service';

-- user_notification
CREATE TABLE `user_notification` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `link` TEXT NULL,
  `title` VARCHAR(255) NULL,
  `is_read` TINYINT(1) NULL,
  `message` TEXT NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `tenant_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `dismissed` TINYINT(1) NULL,
  `end_at` DATETIME(3) NULL,
  `exam_id` BIGINT UNSIGNED NULL,
  `start_at` DATETIME(3) NULL,
  `notice_id` VARCHAR(191) NULL,
  `office_document_id` VARCHAR(191) NULL,
  `document_edition` TEXT NULL,
  `acknowledgement_required` TINYINT(1) NULL,
  `read_at` DATETIME(3) NULL,
  `acknowledged_at` DATETIME(3) NULL,
  CHECK (`is_read` IS NULL OR `is_read` IN (0,1)),
  CHECK (`dismissed` IS NULL OR `dismissed` IN (0,1)),
  CHECK (`acknowledgement_required` IS NULL OR `acknowledgement_required` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='消息中心：用户通知主表';

-- user_notification.query
CREATE TABLE `user_notification_query` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `record_id` VARCHAR(191) NULL,
  `exam_id` VARCHAR(191) NULL,
  `service_id` VARCHAR(191) NULL,
  `batch_id` VARCHAR(191) NULL,
  `slip_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `user_notification` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='消息中心：用户通知／跳转页面参数；所属表：user_notification';

-- attachments
CREATE TABLE `attachments` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` BIGINT UNSIGNED NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` BIGINT UNSIGNED NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` BIGINT UNSIGNED NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` BIGINT UNSIGNED NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`employee_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='附件管理：文件元数据与业务关联（文件正文存磁盘）主表';

-- biz_contracts
CREATE TABLE `biz_contracts` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `customer_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `version` DECIMAL(24,6) NULL,
  `amount` DECIMAL(24,6) NULL,
  `code` VARCHAR(191) NULL,
  `start_date` DATE NULL,
  `end_date` DATE NULL,
  `scope` TEXT NULL,
  `signed_date` DATE NULL,
  `updated_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `opportunity_id` VARCHAR(191) NULL,
  `quote_id` VARCHAR(191) NULL,
  `notes` TEXT NULL,
  `payment_summary` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：销售合同主表';

-- biz_contracts.files
CREATE TABLE `biz_contracts_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_contracts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：销售合同／附件信息；所属表：biz_contracts';

-- biz_contracts.history
CREATE TABLE `biz_contracts_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_contracts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：销售合同／操作历史；所属表：biz_contracts';

-- biz_contracts.memberIds
CREATE TABLE `biz_contracts_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_contracts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：销售合同／参与成员；所属表：biz_contracts';

-- biz_contracts.assignmentHistory
CREATE TABLE `biz_contracts_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_contracts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：销售合同／负责人分派历史；所属表：biz_contracts';

-- biz_contracts.amendmentHistory
CREATE TABLE `biz_contracts_amendment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `at` DATETIME(3) NULL,
  `before` DECIMAL(24,6) NULL,
  `after` DECIMAL(24,6) NULL,
  `type` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_contracts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：销售合同／合同调整历史；所属表：biz_contracts';

-- biz_opportunities
CREATE TABLE `biz_opportunities` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `customer_id` BIGINT UNSIGNED NULL,
  `amount` DECIMAL(24,6) NULL,
  `due_date` DATE NULL,
  `priority` TEXT NULL,
  `stage` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `next_follow_up_date` DATE NULL,
  `lost_reason` TEXT NULL,
  `notes` TEXT NULL,
  `competitor` TEXT NULL,
  `decision_process` TEXT NULL,
  `win_probability` DECIMAL(24,6) NULL,
  `lead_id` BIGINT UNSIGNED NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：商机与跟进主表';

-- biz_opportunities.files
CREATE TABLE `biz_opportunities_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_opportunities` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：商机与跟进／附件信息；所属表：biz_opportunities';

-- biz_opportunities.memberIds
CREATE TABLE `biz_opportunities_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_opportunities` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：商机与跟进／参与成员；所属表：biz_opportunities';

-- biz_opportunities.history
CREATE TABLE `biz_opportunities_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_opportunities` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：商机与跟进／操作历史；所属表：biz_opportunities';

-- biz_opportunities.assignmentHistory
CREATE TABLE `biz_opportunities_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_opportunities` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：商机与跟进／负责人分派历史；所属表：biz_opportunities';

-- biz_opportunities.followups
CREATE TABLE `biz_opportunities_followups` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `contact` TEXT NULL,
  `content` TEXT NULL,
  `next_follow_up_date` DATE NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_opportunities` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：商机与跟进／跟进记录；所属表：biz_opportunities';

-- biz_quotes
CREATE TABLE `biz_quotes` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `customer_id` BIGINT UNSIGNED NULL,
  `opportunity_id` VARCHAR(191) NULL,
  `due_date` DATE NULL,
  `amount` DECIMAL(24,6) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `previous_quote_id` BIGINT UNSIGNED NULL,
  `series_id` BIGINT UNSIGNED NULL,
  `revision_no` DECIMAL(24,6) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：报价管理主表';

-- biz_quotes.files
CREATE TABLE `biz_quotes_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_quotes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：报价管理／附件信息；所属表：biz_quotes';

-- biz_quotes.memberIds
CREATE TABLE `biz_quotes_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_quotes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：报价管理／参与成员；所属表：biz_quotes';

-- biz_quotes.items
CREATE TABLE `biz_quotes_items` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `quantity` DECIMAL(24,6) NULL,
  `price` DECIMAL(24,6) NULL,
  `total` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_quotes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：报价管理／项目明细；所属表：biz_quotes';

-- biz_quotes.history
CREATE TABLE `biz_quotes_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_quotes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：报价管理／操作历史；所属表：biz_quotes';

-- biz_quotes.assignmentHistory
CREATE TABLE `biz_quotes_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_quotes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：报价管理／负责人分派历史；所属表：biz_quotes';

-- biz_requisitions
CREATE TABLE `biz_requisitions` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `name` VARCHAR(255) NULL,
  `notes` TEXT NULL,
  `category` VARCHAR(191) NULL,
  `stock_id` VARCHAR(191) NULL,
  `quantity` DECIMAL(24,6) NULL,
  `due_date` DATE NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `reviewer_id` VARCHAR(191) NULL,
  `reviewed_by` TEXT NULL,
  `issued_quantity` DECIMAL(24,6) NULL,
  `confirmed_quantity` DECIMAL(24,6) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：领用申请主表';

-- biz_requisitions.files
CREATE TABLE `biz_requisitions_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_requisitions` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：领用申请／附件信息；所属表：biz_requisitions';

-- biz_requisitions.memberIds
CREATE TABLE `biz_requisitions_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_requisitions` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：领用申请／参与成员；所属表：biz_requisitions';

-- biz_requisitions.history
CREATE TABLE `biz_requisitions_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_requisitions` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：领用申请／操作历史；所属表：biz_requisitions';

-- biz_collections
CREATE TABLE `biz_collections` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `settlement_mode` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `installment_type` TEXT NULL,
  `condition_type` TEXT NULL,
  `condition_date` DATE NULL,
  `condition_text` TEXT NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `milestone_id` VARCHAR(191) NULL,
  `acceptance_id` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `amount` DECIMAL(24,6) NULL,
  `due_date` DATE NULL,
  `reference` TEXT NULL,
  `notes` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `settlement_summary` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：回款计划主表';

-- biz_collections.files
CREATE TABLE `biz_collections_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_collections` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：回款计划／附件信息；所属表：biz_collections';

-- biz_collections.memberIds
CREATE TABLE `biz_collections_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_collections` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：回款计划／参与成员；所属表：biz_collections';

-- biz_collections.history
CREATE TABLE `biz_collections_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_collections` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：回款计划／操作历史；所属表：biz_collections';

-- biz_collections.assignmentHistory
CREATE TABLE `biz_collections_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_collections` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：回款计划／负责人分派历史；所属表：biz_collections';

-- biz_collections.reminderHistory
CREATE TABLE `biz_collections_reminder_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `contact` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_collections` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：回款计划／催款提醒历史；所属表：biz_collections';

-- biz_collections.conditionConfirmation
CREATE TABLE `biz_collections_condition_confirmation` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_collections` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：回款计划／回款条件确认；所属表：biz_collections';

-- biz_requirements
CREATE TABLE `biz_requirements` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `requirement_type` TEXT NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `source` TEXT NULL,
  `criteria` TEXT NULL,
  `priority` TEXT NULL,
  `due_date` DATE NULL,
  `notes` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：产品需求主表';

-- biz_requirements.files
CREATE TABLE `biz_requirements_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_requirements` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：产品需求／附件信息；所属表：biz_requirements';

-- biz_requirements.memberIds
CREATE TABLE `biz_requirements_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_requirements` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：产品需求／参与成员；所属表：biz_requirements';

-- biz_requirements.history
CREATE TABLE `biz_requirements_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_requirements` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：产品需求／操作历史；所属表：biz_requirements';

-- biz_requirements.assignmentHistory
CREATE TABLE `biz_requirements_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_requirements` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：产品需求／负责人分派历史；所属表：biz_requirements';

-- biz_milestones
CREATE TABLE `biz_milestones` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `start_date` DATE NULL,
  `blocked_reason` TEXT NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `due_date` DATE NULL,
  `deliverables` TEXT NULL,
  `notes` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `depends_on_id` BIGINT UNSIGNED NULL,
  `actual_start` DATE NULL,
  `actual_end` DATE NULL,
  `delay_reason` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：计划与里程碑主表';

-- biz_milestones.files
CREATE TABLE `biz_milestones_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_milestones` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：计划与里程碑／附件信息；所属表：biz_milestones';

-- biz_milestones.memberIds
CREATE TABLE `biz_milestones_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_milestones` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：计划与里程碑／参与成员；所属表：biz_milestones';

-- biz_milestones.history
CREATE TABLE `biz_milestones_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_milestones` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：计划与里程碑／操作历史；所属表：biz_milestones';

-- biz_milestones.assignmentHistory
CREATE TABLE `biz_milestones_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_milestones` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：计划与里程碑／负责人分派历史；所属表：biz_milestones';

-- biz_risks
CREATE TABLE `biz_risks` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `severity` TEXT NULL,
  `mitigation` TEXT NULL,
  `due_date` DATE NULL,
  `notes` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `probability` TEXT NULL,
  `impact` TEXT NULL,
  `trigger` TEXT NULL,
  `escalation` TEXT NULL,
  `closure_evidence` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：风险管理主表';

-- biz_risks.files
CREATE TABLE `biz_risks_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_risks` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：风险管理／附件信息；所属表：biz_risks';

-- biz_risks.memberIds
CREATE TABLE `biz_risks_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_risks` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：风险管理／参与成员；所属表：biz_risks';

-- biz_risks.history
CREATE TABLE `biz_risks_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_risks` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：风险管理／操作历史；所属表：biz_risks';

-- biz_risks.assignmentHistory
CREATE TABLE `biz_risks_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_risks` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：风险管理／负责人分派历史；所属表：biz_risks';

-- biz_expenses
CREATE TABLE `biz_expenses` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `name` VARCHAR(255) NULL,
  `category` VARCHAR(191) NULL,
  `due_date` DATE NULL,
  `reference` TEXT NULL,
  `notes` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(191) NULL,
  `request_hash` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：费用报销主表';

-- biz_expenses.files
CREATE TABLE `biz_expenses_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `mime_type` VARCHAR(255) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_expenses` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：费用报销／附件信息；所属表：biz_expenses';

-- biz_expenses.memberIds
CREATE TABLE `biz_expenses_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_expenses` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：费用报销／参与成员；所属表：biz_expenses';

-- biz_expenses.items
CREATE TABLE `biz_expenses_items` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `quantity` DECIMAL(24,6) NULL,
  `price` DECIMAL(24,6) NULL,
  `total` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_expenses` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：费用报销／项目明细；所属表：biz_expenses';

-- biz_expenses.history
CREATE TABLE `biz_expenses_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_expenses` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：费用报销／操作历史；所属表：biz_expenses';

-- biz_invoices
CREATE TABLE `biz_invoices` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `name` VARCHAR(255) NULL,
  `counterparty` TEXT NULL,
  `tax_id` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `amount` DECIMAL(24,6) NULL,
  `category` VARCHAR(191) NULL,
  `reference` TEXT NULL,
  `notes` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：发票管理主表';

-- biz_invoices.files
CREATE TABLE `biz_invoices_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_invoices` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：发票管理／附件信息；所属表：biz_invoices';

-- biz_invoices.memberIds
CREATE TABLE `biz_invoices_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_invoices` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：发票管理／参与成员；所属表：biz_invoices';

-- biz_invoices.history
CREATE TABLE `biz_invoices_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_invoices` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：发票管理／操作历史；所属表：biz_invoices';

-- biz_budgets
CREATE TABLE `biz_budgets` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `name` VARCHAR(255) NULL,
  `code` VARCHAR(191) NULL,
  `start_date` DATE NULL,
  `end_date` DATE NULL,
  `amount` DECIMAL(24,6) NULL,
  `category` VARCHAR(191) NULL,
  `notes` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：预算与分析主表';

-- biz_budgets.files
CREATE TABLE `biz_budgets_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_budgets` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：预算与分析／附件信息；所属表：biz_budgets';

-- biz_budgets.memberIds
CREATE TABLE `biz_budgets_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_budgets` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：预算与分析／参与成员；所属表：biz_budgets';

-- biz_budgets.history
CREATE TABLE `biz_budgets_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_budgets` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：预算与分析／操作历史；所属表：biz_budgets';

-- biz_tasks
CREATE TABLE `biz_tasks` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `requirement_id` VARCHAR(191) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `milestone_id` VARCHAR(191) NULL,
  `release_id` VARCHAR(191) NULL,
  `due_date` DATE NULL,
  `updated_at` DATETIME(3) NULL,
  `progress` DECIMAL(24,6) NULL,
  `start_date` DATE NULL,
  `estimated_hours` DECIMAL(24,6) NULL,
  `actual_hours` DECIMAL(24,6) NULL,
  `blocked_reason` TEXT NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `iteration_id` BIGINT UNSIGNED NULL,
  `design_id` BIGINT UNSIGNED NULL,
  `depends_on_id` BIGINT UNSIGNED NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：研发任务主表';

-- biz_tasks.history
CREATE TABLE `biz_tasks_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_tasks` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：研发任务／操作历史；所属表：biz_tasks';

-- biz_tasks.files
CREATE TABLE `biz_tasks_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_tasks` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：研发任务／附件信息；所属表：biz_tasks';

-- biz_tasks.memberIds
CREATE TABLE `biz_tasks_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_tasks` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：研发任务／参与成员；所属表：biz_tasks';

-- biz_tasks.assignmentHistory
CREATE TABLE `biz_tasks_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_tasks` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：研发任务／负责人分派历史；所属表：biz_tasks';

-- biz_releases
CREATE TABLE `biz_releases` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `code` VARCHAR(191) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `due_date` DATE NULL,
  `scope` TEXT NULL,
  `rollback` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `deployment_record` TEXT NULL,
  `deployed_at` DATETIME(3) NULL,
  `verification` TEXT NULL,
  `published_at` DATETIME(3) NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `deployment_id` BIGINT UNSIGNED NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：版本发布主表';

-- biz_releases.files
CREATE TABLE `biz_releases_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_releases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：版本发布／附件信息；所属表：biz_releases';

-- biz_releases.memberIds
CREATE TABLE `biz_releases_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_releases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：版本发布／参与成员；所属表：biz_releases';

-- biz_releases.requirementIds
CREATE TABLE `biz_releases_requirement_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_releases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：版本发布／关联需求；所属表：biz_releases';

-- biz_releases.history
CREATE TABLE `biz_releases_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_releases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：版本发布／操作历史；所属表：biz_releases';

-- biz_releases.assignmentHistory
CREATE TABLE `biz_releases_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_releases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：版本发布／负责人分派历史；所属表：biz_releases';

-- biz_testcases
CREATE TABLE `biz_testcases` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `requirement_id` VARCHAR(191) NULL,
  `steps` TEXT NULL,
  `expected` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：测试用例主表';

-- biz_testcases.files
CREATE TABLE `biz_testcases_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_testcases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：测试用例／附件信息；所属表：biz_testcases';

-- biz_testcases.memberIds
CREATE TABLE `biz_testcases_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_testcases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：测试用例／参与成员；所属表：biz_testcases';

-- biz_testcases.history
CREATE TABLE `biz_testcases_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_testcases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：测试用例／操作历史；所属表：biz_testcases';

-- biz_testcases.assignmentHistory
CREATE TABLE `biz_testcases_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_testcases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：测试用例／负责人分派历史；所属表：biz_testcases';

-- biz_testruns
CREATE TABLE `biz_testruns` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `testcase_id` VARCHAR(191) NULL,
  `release_id` VARCHAR(191) NULL,
  `result` TEXT NULL,
  `environment` TEXT NULL,
  `actual_result` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `defect_id` VARCHAR(191) NULL,
  `executed_at` DATETIME(3) NULL,
  `execution_sequence` DECIMAL(24,6) NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：测试执行主表';

-- biz_testruns.files
CREATE TABLE `biz_testruns_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_testruns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：测试执行／附件信息；所属表：biz_testruns';

-- biz_testruns.memberIds
CREATE TABLE `biz_testruns_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_testruns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：测试执行／参与成员；所属表：biz_testruns';

-- biz_testruns.history
CREATE TABLE `biz_testruns_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_testruns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：测试执行／操作历史；所属表：biz_testruns';

-- biz_testruns.assignmentHistory
CREATE TABLE `biz_testruns_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_testruns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：测试执行／负责人分派历史；所属表：biz_testruns';

-- biz_testruns.caseSnapshot
CREATE TABLE `biz_testruns_case_snapshot` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `version` DECIMAL(24,6) NULL,
  `name` VARCHAR(255) NULL,
  `steps` TEXT NULL,
  `expected` TEXT NULL,
  `requirement_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_testruns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：测试执行／测试用例快照；所属表：biz_testruns';

-- biz_defects
CREATE TABLE `biz_defects` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `task_id` VARCHAR(191) NULL,
  `test_run_id` VARCHAR(191) NULL,
  `found_release_id` VARCHAR(191) NULL,
  `fix_release_id` VARCHAR(191) NULL,
  `severity` TEXT NULL,
  `steps` TEXT NULL,
  `expected` TEXT NULL,
  `environment` TEXT NULL,
  `actual_result` TEXT NULL,
  `regression_result` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：缺陷与回归主表';

-- biz_defects.files
CREATE TABLE `biz_defects_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_defects` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：缺陷与回归／附件信息；所属表：biz_defects';

-- biz_defects.memberIds
CREATE TABLE `biz_defects_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_defects` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：缺陷与回归／参与成员；所属表：biz_defects';

-- biz_defects.history
CREATE TABLE `biz_defects_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_defects` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：缺陷与回归／操作历史；所属表：biz_defects';

-- biz_defects.assignmentHistory
CREATE TABLE `biz_defects_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_defects` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：缺陷与回归／负责人分派历史；所属表：biz_defects';

-- biz_acceptances
CREATE TABLE `biz_acceptances` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `milestone_id` VARCHAR(191) NULL,
  `customer_contact` TEXT NULL,
  `deliverables` TEXT NULL,
  `criteria` TEXT NULL,
  `due_date` DATE NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `confirmed_date` DATE NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付与验收主表';

-- biz_acceptances.files
CREATE TABLE `biz_acceptances_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_acceptances` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付与验收／附件信息；所属表：biz_acceptances';

-- biz_acceptances.memberIds
CREATE TABLE `biz_acceptances_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_acceptances` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付与验收／参与成员；所属表：biz_acceptances';

-- biz_acceptances.acceptanceItems
CREATE TABLE `biz_acceptances_acceptance_items` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `criteria` TEXT NULL,
  `result` TEXT NULL,
  `rectification` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_acceptances` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付与验收／验收项目；所属表：biz_acceptances';

-- biz_acceptances.history
CREATE TABLE `biz_acceptances_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_acceptances` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付与验收／操作历史；所属表：biz_acceptances';

-- biz_acceptances.assignmentHistory
CREATE TABLE `biz_acceptances_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_acceptances` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付与验收／负责人分派历史；所属表：biz_acceptances';

-- biz_acceptances.acceptanceRounds
CREATE TABLE `biz_acceptances_acceptance_rounds` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `result` TEXT NULL,
  `customer_contact` TEXT NULL,
  `confirmed_date` DATE NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_acceptances` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付与验收／验收轮次；所属表：biz_acceptances';

-- biz_acceptances.acceptanceRounds.items
CREATE TABLE `biz_acceptances_acceptance_rounds_items` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `name` VARCHAR(255) NULL,
  `criteria` TEXT NULL,
  `result` TEXT NULL,
  `rectification` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_acceptances_acceptance_rounds` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付与验收／验收轮次／项目明细；所属表：biz_acceptances_acceptance_rounds';

-- biz_acceptances.acceptanceRounds.files
CREATE TABLE `biz_acceptances_acceptance_rounds_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_acceptances_acceptance_rounds` (row_key) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付与验收／验收轮次／附件信息；所属表：biz_acceptances_acceptance_rounds';

-- biz_changes
CREATE TABLE `biz_changes` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `impact` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `due_date` DATE NULL,
  `scope_after` TEXT NULL,
  `customer_confirmation` TEXT NULL,
  `confirmed_date` DATE NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `plan_adjustment` TEXT NULL,
  `contract_impact` TEXT NULL,
  `contract_amendment_id` BIGINT UNSIGNED NULL,
  `execution_evidence` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：变更管理主表';

-- biz_changes.files
CREATE TABLE `biz_changes_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_changes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：变更管理／附件信息；所属表：biz_changes';

-- biz_changes.memberIds
CREATE TABLE `biz_changes_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_changes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：变更管理／参与成员；所属表：biz_changes';

-- biz_changes.history
CREATE TABLE `biz_changes_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_changes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：变更管理／操作历史；所属表：biz_changes';

-- biz_changes.assignmentHistory
CREATE TABLE `biz_changes_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_changes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：变更管理／负责人分派历史；所属表：biz_changes';

-- biz_changes.baseline
CREATE TABLE `biz_changes_baseline` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `scope` TEXT NULL,
  `start_date` DATE NULL,
  `end_date` DATE NULL,
  `budget` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_changes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：变更管理／原始基线快照；所属表：biz_changes';

-- biz_changes.appliedPlan
CREATE TABLE `biz_changes_applied_plan` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `scope` TEXT NULL,
  `start_date` DATE NULL,
  `end_date` DATE NULL,
  `budget` DECIMAL(24,6) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_changes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：变更管理／生效计划快照；所属表：biz_changes';

-- biz_deliverytasks
CREATE TABLE `biz_deliverytasks` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `milestone_id` VARCHAR(191) NULL,
  `start_date` DATE NULL,
  `due_date` DATE NULL,
  `deliverables` TEXT NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `progress` DECIMAL(24,6) NULL,
  `estimated_hours` DECIMAL(24,6) NULL,
  `actual_hours` DECIMAL(24,6) NULL,
  `blocked_reason` TEXT NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `depends_on_id` BIGINT UNSIGNED NULL,
  `actual_start` DATE NULL,
  `actual_end` DATE NULL,
  `delay_reason` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付任务主表';

-- biz_deliverytasks.files
CREATE TABLE `biz_deliverytasks_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  `mime_type` VARCHAR(255) NULL,
  `tenant_id` VARCHAR(191) NULL,
  `training_id` VARCHAR(191) NULL,
  `uploaded_at` DATETIME(3) NULL,
  `training_report_id` VARCHAR(191) NULL,
  `category` VARCHAR(191) NULL,
  `contract_id` VARCHAR(191) NULL,
  `employee_id` VARCHAR(191) NULL,
  `business_id` VARCHAR(191) NULL,
  `seed_source` TEXT NULL,
  `simulation` TINYINT(1) NULL,
  `notice_id` VARCHAR(191) NULL,
  `service_application_id` VARCHAR(191) NULL,
  `service_result_id` VARCHAR(191) NULL,
  `payroll_batch_id` VARCHAR(191) NULL,
  CHECK (`simulation` IS NULL OR `simulation` IN (0,1)),
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_deliverytasks` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付任务／附件信息；所属表：biz_deliverytasks';

-- biz_deliverytasks.memberIds
CREATE TABLE `biz_deliverytasks_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_deliverytasks` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付任务／参与成员；所属表：biz_deliverytasks';

-- biz_deliverytasks.history
CREATE TABLE `biz_deliverytasks_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_deliverytasks` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付任务／操作历史；所属表：biz_deliverytasks';

-- biz_deliverytasks.assignmentHistory
CREATE TABLE `biz_deliverytasks_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_deliverytasks` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：交付任务／负责人分派历史；所属表：biz_deliverytasks';

-- biz_contractamendments
CREATE TABLE `biz_contractamendments` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `contract_id` VARCHAR(191) NULL,
  `change_type` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `reason` TEXT NULL,
  `customer_confirmation` TEXT NULL,
  `confirmed_date` DATE NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：合同调整与终止主表';

-- biz_contractamendments.files
CREATE TABLE `biz_contractamendments_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_contractamendments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：合同调整与终止／附件信息；所属表：biz_contractamendments';

-- biz_contractamendments.memberIds
CREATE TABLE `biz_contractamendments_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_contractamendments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：合同调整与终止／参与成员；所属表：biz_contractamendments';

-- biz_contractamendments.history
CREATE TABLE `biz_contractamendments_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_contractamendments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：合同调整与终止／操作历史；所属表：biz_contractamendments';

-- biz_contractamendments.assignmentHistory
CREATE TABLE `biz_contractamendments_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_contractamendments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：合同调整与终止／负责人分派历史；所属表：biz_contractamendments';

-- biz_contractamendments.baseline
CREATE TABLE `biz_contractamendments_baseline` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `amount` DECIMAL(24,6) NULL,
  `version` DECIMAL(24,6) NULL,
  `status` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_contractamendments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：合同调整与终止／原始基线快照；所属表：biz_contractamendments';

-- customer.customerAssignments
CREATE TABLE `customers_assignments` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  `reason` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `customers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='客户归属变更记录，所属父表：客户档案';

-- biz_leads
CREATE TABLE `biz_leads` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `company_name` TEXT NULL,
  `contact_name` TEXT NULL,
  `contact_phone` TEXT NULL,
  `contact_email` TEXT NULL,
  `source` TEXT NULL,
  `need` TEXT NULL,
  `amount` DECIMAL(24,6) NULL,
  `due_date` DATE NULL,
  `next_follow_up_date` DATE NULL,
  `priority` TEXT NULL,
  `invalid_reason` TEXT NULL,
  `converted_customer_id` BIGINT UNSIGNED NULL,
  `converted_opportunity_id` BIGINT UNSIGNED NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售线索';

-- biz_leads.files
CREATE TABLE `biz_leads_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_leads` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售线索的files明细，所属父表：销售线索';

-- biz_leads.memberIds
CREATE TABLE `biz_leads_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_leads` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售线索的memberIds明细，所属父表：销售线索';

-- biz_leads.history
CREATE TABLE `biz_leads_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_leads` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售线索的history明细，所属父表：销售线索';

-- biz_leads.assignmentHistory
CREATE TABLE `biz_leads_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_leads` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售线索的assignmentHistory明细，所属父表：销售线索';

-- biz_salesactivities
CREATE TABLE `biz_salesactivities` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `customer_id` BIGINT UNSIGNED NULL,
  `lead_id` BIGINT UNSIGNED NULL,
  `opportunity_id` BIGINT UNSIGNED NULL,
  `activity_type` TEXT NULL,
  `contact_name` TEXT NULL,
  `due_date` DATE NULL,
  `location` TEXT NULL,
  `objective` TEXT NULL,
  `outcome` TEXT NULL,
  `next_action` TEXT NULL,
  `next_follow_up_date` DATE NULL,
  `actual_hours` DECIMAL(24,6) NULL,
  `completed_at` DATETIME(3) NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='跟进与拜访';

-- biz_salesactivities.files
CREATE TABLE `biz_salesactivities_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_salesactivities` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='跟进与拜访的files明细，所属父表：跟进与拜访';

-- biz_salesactivities.memberIds
CREATE TABLE `biz_salesactivities_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_salesactivities` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='跟进与拜访的memberIds明细，所属父表：跟进与拜访';

-- biz_salesactivities.history
CREATE TABLE `biz_salesactivities_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_salesactivities` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='跟进与拜访的history明细，所属父表：跟进与拜访';

-- biz_salesactivities.assignmentHistory
CREATE TABLE `biz_salesactivities_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_salesactivities` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='跟进与拜访的assignmentHistory明细，所属父表：跟进与拜访';

-- biz_customercare
CREATE TABLE `biz_customercare` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `customer_id` BIGINT UNSIGNED NULL,
  `contract_id` BIGINT UNSIGNED NULL,
  `category` TEXT NULL,
  `priority` TEXT NULL,
  `contact_name` TEXT NULL,
  `due_date` DATE NULL,
  `request` TEXT NULL,
  `resolution` TEXT NULL,
  `satisfaction` TEXT NULL,
  `next_follow_up_date` DATE NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='客户服务与回访';

-- biz_customercare.files
CREATE TABLE `biz_customercare_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_customercare` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='客户服务与回访的files明细，所属父表：客户服务与回访';

-- biz_customercare.memberIds
CREATE TABLE `biz_customercare_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_customercare` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='客户服务与回访的memberIds明细，所属父表：客户服务与回访';

-- biz_customercare.history
CREATE TABLE `biz_customercare_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_customercare` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='客户服务与回访的history明细，所属父表：客户服务与回访';

-- biz_customercare.assignmentHistory
CREATE TABLE `biz_customercare_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_customercare` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='客户服务与回访的assignmentHistory明细，所属父表：客户服务与回访';

-- biz_salestargets
CREATE TABLE `biz_salestargets` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `period` TEXT NULL,
  `target_amount` DECIMAL(24,6) NULL,
  `visit_target` DECIMAL(24,6) NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售目标';

-- biz_salestargets.files
CREATE TABLE `biz_salestargets_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_salestargets` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售目标的files明细，所属父表：销售目标';

-- biz_salestargets.memberIds
CREATE TABLE `biz_salestargets_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_salestargets` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售目标的memberIds明细，所属父表：销售目标';

-- biz_salestargets.history
CREATE TABLE `biz_salestargets_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_salestargets` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售目标的history明细，所属父表：销售目标';

-- biz_salestargets.assignmentHistory
CREATE TABLE `biz_salestargets_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_salestargets` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售目标的assignmentHistory明细，所属父表：销售目标';

-- biz_salesproducts
CREATE TABLE `biz_salesproducts` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `code` TEXT NULL,
  `category` TEXT NULL,
  `unit` TEXT NULL,
  `specification` TEXT NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品与服务目录';

-- biz_salesproducts.files
CREATE TABLE `biz_salesproducts_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_salesproducts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品与服务目录的files明细，所属父表：产品与服务目录';

-- biz_salesproducts.memberIds
CREATE TABLE `biz_salesproducts_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_salesproducts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品与服务目录的memberIds明细，所属父表：产品与服务目录';

-- biz_salesproducts.history
CREATE TABLE `biz_salesproducts_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_salesproducts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品与服务目录的history明细，所属父表：产品与服务目录';

-- biz_salesproducts.assignmentHistory
CREATE TABLE `biz_salesproducts_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_salesproducts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品与服务目录的assignmentHistory明细，所属父表：产品与服务目录';

-- biz_priceplans
CREATE TABLE `biz_priceplans` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `amount` DECIMAL(24,6) NULL,
  `tax_rate` DECIMAL(24,6) NULL,
  `start_date` DATE NULL,
  `end_date` DATE NULL,
  `scope` TEXT NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='标准价格与报价方案';

-- biz_priceplans.files
CREATE TABLE `biz_priceplans_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_priceplans` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='标准价格与报价方案的files明细，所属父表：标准价格与报价方案';

-- biz_priceplans.memberIds
CREATE TABLE `biz_priceplans_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_priceplans` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='标准价格与报价方案的memberIds明细，所属父表：标准价格与报价方案';

-- biz_priceplans.history
CREATE TABLE `biz_priceplans_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_priceplans` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='标准价格与报价方案的history明细，所属父表：标准价格与报价方案';

-- biz_priceplans.assignmentHistory
CREATE TABLE `biz_priceplans_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_priceplans` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='标准价格与报价方案的assignmentHistory明细，所属父表：标准价格与报价方案';

-- biz_discountrequests
CREATE TABLE `biz_discountrequests` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `quote_id` BIGINT UNSIGNED NULL,
  `requested_amount` DECIMAL(24,6) NULL,
  `reason` TEXT NULL,
  `due_date` DATE NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='特殊折扣申请';

-- biz_discountrequests.files
CREATE TABLE `biz_discountrequests_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_discountrequests` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='特殊折扣申请的files明细，所属父表：特殊折扣申请';

-- biz_discountrequests.memberIds
CREATE TABLE `biz_discountrequests_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_discountrequests` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='特殊折扣申请的memberIds明细，所属父表：特殊折扣申请';

-- biz_discountrequests.history
CREATE TABLE `biz_discountrequests_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_discountrequests` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='特殊折扣申请的history明细，所属父表：特殊折扣申请';

-- biz_discountrequests.assignmentHistory
CREATE TABLE `biz_discountrequests_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_discountrequests` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='特殊折扣申请的assignmentHistory明细，所属父表：特殊折扣申请';

-- biz_saleshandoffs
CREATE TABLE `biz_saleshandoffs` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `contract_id` BIGINT UNSIGNED NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `receiver_id` BIGINT UNSIGNED NULL,
  `due_date` DATE NULL,
  `scope` TEXT NULL,
  `commitments` TEXT NULL,
  `risks` TEXT NULL,
  `notes` TEXT NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售交接';

-- biz_saleshandoffs.files
CREATE TABLE `biz_saleshandoffs_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_saleshandoffs` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售交接的files明细，所属父表：销售交接';

-- biz_saleshandoffs.memberIds
CREATE TABLE `biz_saleshandoffs_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_saleshandoffs` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售交接的memberIds明细，所属父表：销售交接';

-- biz_saleshandoffs.history
CREATE TABLE `biz_saleshandoffs_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_saleshandoffs` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售交接的history明细，所属父表：销售交接';

-- biz_saleshandoffs.assignmentHistory
CREATE TABLE `biz_saleshandoffs_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_saleshandoffs` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='销售交接的assignmentHistory明细，所属父表：销售交接';

-- biz_productportfolio
CREATE TABLE `biz_productportfolio` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `code` TEXT NULL,
  `category` TEXT NULL,
  `target_users` TEXT NULL,
  `positioning` TEXT NULL,
  `problem` TEXT NULL,
  `value` TEXT NULL,
  `metrics` TEXT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品档案';

-- biz_productportfolio.files
CREATE TABLE `biz_productportfolio_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productportfolio` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品档案的files明细';

-- biz_productportfolio.memberIds
CREATE TABLE `biz_productportfolio_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productportfolio` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品档案的memberIds明细';

-- biz_productportfolio.history
CREATE TABLE `biz_productportfolio_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productportfolio` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品档案的history明细';

-- biz_productportfolio.assignmentHistory
CREATE TABLE `biz_productportfolio_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productportfolio` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品档案的assignmentHistory明细';

-- biz_productroadmaps
CREATE TABLE `biz_productroadmaps` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `period` TEXT NULL,
  `objective` TEXT NULL,
  `scope` TEXT NULL,
  `dependencies` TEXT NULL,
  `priority` TEXT NULL,
  `start_date` DATE NULL,
  `due_date` DATE NULL,
  `criteria` TEXT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品路线图';

-- biz_productroadmaps.files
CREATE TABLE `biz_productroadmaps_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productroadmaps` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品路线图的files明细';

-- biz_productroadmaps.memberIds
CREATE TABLE `biz_productroadmaps_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productroadmaps` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品路线图的memberIds明细';

-- biz_productroadmaps.history
CREATE TABLE `biz_productroadmaps_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productroadmaps` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品路线图的history明细';

-- biz_productroadmaps.assignmentHistory
CREATE TABLE `biz_productroadmaps_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productroadmaps` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品路线图的assignmentHistory明细';

-- biz_userresearch
CREATE TABLE `biz_userresearch` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `method` TEXT NULL,
  `audience` TEXT NULL,
  `questions` TEXT NULL,
  `plan` TEXT NULL,
  `due_date` DATE NULL,
  `sample_size` DECIMAL(24,6) NULL,
  `findings` TEXT NULL,
  `evidence` TEXT NULL,
  `recommendations` TEXT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='用户调研';

-- biz_userresearch.files
CREATE TABLE `biz_userresearch_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_userresearch` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='用户调研的files明细';

-- biz_userresearch.memberIds
CREATE TABLE `biz_userresearch_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_userresearch` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='用户调研的memberIds明细';

-- biz_userresearch.history
CREATE TABLE `biz_userresearch_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_userresearch` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='用户调研的history明细';

-- biz_userresearch.assignmentHistory
CREATE TABLE `biz_userresearch_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_userresearch` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='用户调研的assignmentHistory明细';

-- biz_competitoranalyses
CREATE TABLE `biz_competitoranalyses` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `competitor` TEXT NULL,
  `analyzed_date` DATE NULL,
  `source_url` TEXT NULL,
  `scope` TEXT NULL,
  `findings` TEXT NULL,
  `evidence` TEXT NULL,
  `recommendations` TEXT NULL,
  `notes` TEXT NULL,
  `our_version` VARCHAR(200) NULL,
  `competitor_version` VARCHAR(200) NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='竞品分析';

-- biz_competitoranalyses.files
CREATE TABLE `biz_competitoranalyses_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_competitoranalyses` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='竞品分析的files明细';

-- biz_competitoranalyses.memberIds
CREATE TABLE `biz_competitoranalyses_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_competitoranalyses` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='竞品分析的memberIds明细';

-- biz_competitoranalyses.history
CREATE TABLE `biz_competitoranalyses_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_competitoranalyses` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='竞品分析的history明细';

-- biz_competitoranalyses.assignmentHistory
CREATE TABLE `biz_competitoranalyses_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_competitoranalyses` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='竞品分析的assignmentHistory明细';

-- biz_productfeedback
CREATE TABLE `biz_productfeedback` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `channel` TEXT NULL,
  `reporter` TEXT NULL,
  `scenario` TEXT NULL,
  `problem` TEXT NULL,
  `impact` TEXT NULL,
  `priority` TEXT NULL,
  `decision` TEXT NULL,
  `reason` TEXT NULL,
  `requirement_id` BIGINT UNSIGNED NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='用户反馈';

-- biz_productfeedback.files
CREATE TABLE `biz_productfeedback_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productfeedback` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='用户反馈的files明细';

-- biz_productfeedback.memberIds
CREATE TABLE `biz_productfeedback_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productfeedback` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='用户反馈的memberIds明细';

-- biz_productfeedback.history
CREATE TABLE `biz_productfeedback_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productfeedback` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='用户反馈的history明细';

-- biz_productfeedback.assignmentHistory
CREATE TABLE `biz_productfeedback_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productfeedback` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='用户反馈的assignmentHistory明细';

-- biz_productdocs
CREATE TABLE `biz_productdocs` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `requirement_id` BIGINT UNSIGNED NULL,
  `revision` TEXT NULL,
  `due_date` DATE NULL,
  `background` TEXT NULL,
  `goals` TEXT NULL,
  `personas` TEXT NULL,
  `scope` TEXT NULL,
  `exclusions` TEXT NULL,
  `scenarios` TEXT NULL,
  `rules` TEXT NULL,
  `nonfunctional` TEXT NULL,
  `criteria` TEXT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='需求文档（PRD）';

-- biz_productdocs.files
CREATE TABLE `biz_productdocs_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productdocs` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='需求文档（PRD）的files明细';

-- biz_productdocs.memberIds
CREATE TABLE `biz_productdocs_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productdocs` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='需求文档（PRD）的memberIds明细';

-- biz_productdocs.history
CREATE TABLE `biz_productdocs_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productdocs` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='需求文档（PRD）的history明细';

-- biz_productdocs.assignmentHistory
CREATE TABLE `biz_productdocs_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productdocs` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='需求文档（PRD）的assignmentHistory明细';

-- biz_productprototypes
CREATE TABLE `biz_productprototypes` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `requirement_id` BIGINT UNSIGNED NULL,
  `revision` TEXT NULL,
  `due_date` DATE NULL,
  `prototype_url` TEXT NULL,
  `scope` TEXT NULL,
  `interaction` TEXT NULL,
  `exceptions` TEXT NULL,
  `accessibility` TEXT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='原型与交互';

-- biz_productprototypes.files
CREATE TABLE `biz_productprototypes_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productprototypes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='原型与交互的files明细';

-- biz_productprototypes.memberIds
CREATE TABLE `biz_productprototypes_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productprototypes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='原型与交互的memberIds明细';

-- biz_productprototypes.history
CREATE TABLE `biz_productprototypes_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productprototypes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='原型与交互的history明细';

-- biz_productprototypes.assignmentHistory
CREATE TABLE `biz_productprototypes_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productprototypes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='原型与交互的assignmentHistory明细';

-- biz_productreviews
CREATE TABLE `biz_productreviews` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `requirement_id` BIGINT UNSIGNED NULL,
  `prd_id` BIGINT UNSIGNED NULL,
  `prototype_id` BIGINT UNSIGNED NULL,
  `reviewer_id` BIGINT UNSIGNED NULL,
  `due_date` DATE NULL,
  `agenda` TEXT NULL,
  `conclusion` TEXT NULL,
  `action_items` TEXT NULL,
  `prd_version` DECIMAL(24,6) NULL,
  `prototype_version` DECIMAL(24,6) NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='方案评审';

-- biz_productreviews.files
CREATE TABLE `biz_productreviews_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productreviews` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='方案评审的files明细';

-- biz_productreviews.memberIds
CREATE TABLE `biz_productreviews_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productreviews` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='方案评审的memberIds明细';

-- biz_productreviews.history
CREATE TABLE `biz_productreviews_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productreviews` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='方案评审的history明细';

-- biz_productreviews.assignmentHistory
CREATE TABLE `biz_productreviews_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productreviews` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='方案评审的assignmentHistory明细';

-- biz_producthandoffs
CREATE TABLE `biz_producthandoffs` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `requirement_id` BIGINT UNSIGNED NULL,
  `review_id` BIGINT UNSIGNED NULL,
  `receiver_id` BIGINT UNSIGNED NULL,
  `due_date` DATE NULL,
  `scope` TEXT NULL,
  `criteria` TEXT NULL,
  `risks` TEXT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='研发交接';

-- biz_producthandoffs.files
CREATE TABLE `biz_producthandoffs_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_producthandoffs` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='研发交接的files明细';

-- biz_producthandoffs.memberIds
CREATE TABLE `biz_producthandoffs_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_producthandoffs` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='研发交接的memberIds明细';

-- biz_producthandoffs.history
CREATE TABLE `biz_producthandoffs_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_producthandoffs` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='研发交接的history明细';

-- biz_producthandoffs.assignmentHistory
CREATE TABLE `biz_producthandoffs_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_producthandoffs` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='研发交接的assignmentHistory明细';

-- biz_productexperiments
CREATE TABLE `biz_productexperiments` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `requirement_id` BIGINT UNSIGNED NULL,
  `metric` TEXT NULL,
  `hypothesis` TEXT NULL,
  `unit` TEXT NULL,
  `baseline_value` DECIMAL(24,6) NULL,
  `target_value` DECIMAL(24,6) NULL,
  `direction` TEXT NULL,
  `start_date` DATE NULL,
  `due_date` DATE NULL,
  `audience` TEXT NULL,
  `measurement` TEXT NULL,
  `actual_value` DECIMAL(24,6) NULL,
  `sample_size` DECIMAL(24,6) NULL,
  `result` TEXT NULL,
  `findings` TEXT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='效果验证';

-- biz_productexperiments.files
CREATE TABLE `biz_productexperiments_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productexperiments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='效果验证的files明细';

-- biz_productexperiments.memberIds
CREATE TABLE `biz_productexperiments_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productexperiments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='效果验证的memberIds明细';

-- biz_productexperiments.history
CREATE TABLE `biz_productexperiments_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productexperiments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='效果验证的history明细';

-- biz_productexperiments.assignmentHistory
CREATE TABLE `biz_productexperiments_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productexperiments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='效果验证的assignmentHistory明细';

-- biz_productretrospectives
CREATE TABLE `biz_productretrospectives` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `experiment_id` BIGINT UNSIGNED NULL,
  `due_date` DATE NULL,
  `achievements` TEXT NULL,
  `causes` TEXT NULL,
  `actions` TEXT NULL,
  `follow_up_date` DATE NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品复盘';

-- biz_productretrospectives.files
CREATE TABLE `biz_productretrospectives_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productretrospectives` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品复盘的files明细';

-- biz_productretrospectives.memberIds
CREATE TABLE `biz_productretrospectives_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productretrospectives` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品复盘的memberIds明细';

-- biz_productretrospectives.history
CREATE TABLE `biz_productretrospectives_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productretrospectives` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品复盘的history明细';

-- biz_productretrospectives.assignmentHistory
CREATE TABLE `biz_productretrospectives_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_productretrospectives` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='产品复盘的assignmentHistory明细';

-- biz_competitoranalyses.comparisonRows
CREATE TABLE `biz_competitoranalyses_comparison_rows` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `dimension` VARCHAR(80) NULL,
  `ours` TEXT NULL,
  `theirs` TEXT NULL,
  `our_evidence` TEXT NULL,
  `their_evidence` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_competitoranalyses` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='竞品分析逐项产品对比';

-- biz_iterations
CREATE TABLE `biz_iterations` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `release_id` BIGINT UNSIGNED NULL,
  `start_date` DATE NULL,
  `due_date` DATE NULL,
  `capacity_hours` DECIMAL(24,6) NULL,
  `objective` TEXT NULL,
  `retrospective` TEXT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='迭代计划';

-- biz_iterations.files
CREATE TABLE `biz_iterations_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_iterations` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='迭代计划的files明细';

-- biz_iterations.memberIds
CREATE TABLE `biz_iterations_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_iterations` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='迭代计划的memberIds明细';

-- biz_iterations.history
CREATE TABLE `biz_iterations_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_iterations` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='迭代计划的history明细';

-- biz_iterations.assignmentHistory
CREATE TABLE `biz_iterations_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_iterations` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='迭代计划的assignmentHistory明细';

-- biz_techdesigns
CREATE TABLE `biz_techdesigns` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `requirement_id` BIGINT UNSIGNED NULL,
  `revision` TEXT NULL,
  `architecture` TEXT NULL,
  `interfaces` TEXT NULL,
  `security` TEXT NULL,
  `testing` TEXT NULL,
  `risks` TEXT NULL,
  `decision` TEXT NULL,
  `notes` TEXT NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='技术设计与评审';

-- biz_techdesigns.files
CREATE TABLE `biz_techdesigns_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_techdesigns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='技术设计与评审的files明细';

-- biz_techdesigns.memberIds
CREATE TABLE `biz_techdesigns_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_techdesigns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='技术设计与评审的memberIds明细';

-- biz_techdesigns.history
CREATE TABLE `biz_techdesigns_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_techdesigns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='技术设计与评审的history明细';

-- biz_techdesigns.assignmentHistory
CREATE TABLE `biz_techdesigns_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_techdesigns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='技术设计与评审的assignmentHistory明细';

-- biz_codereviews
CREATE TABLE `biz_codereviews` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `task_id` BIGINT UNSIGNED NULL,
  `design_id` BIGINT UNSIGNED NULL,
  `repository_url` TEXT NULL,
  `branch` TEXT NULL,
  `commit` TEXT NULL,
  `review_url` TEXT NULL,
  `findings` TEXT NULL,
  `decision` TEXT NULL,
  `notes` TEXT NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='代码评审记录';

-- biz_codereviews.files
CREATE TABLE `biz_codereviews_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_codereviews` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='代码评审记录的files明细';

-- biz_codereviews.memberIds
CREATE TABLE `biz_codereviews_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_codereviews` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='代码评审记录的memberIds明细';

-- biz_codereviews.history
CREATE TABLE `biz_codereviews_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_codereviews` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='代码评审记录的history明细';

-- biz_codereviews.assignmentHistory
CREATE TABLE `biz_codereviews_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_codereviews` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='代码评审记录的assignmentHistory明细';

-- biz_buildruns
CREATE TABLE `biz_buildruns` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `release_id` BIGINT UNSIGNED NULL,
  `review_id` BIGINT UNSIGNED NULL,
  `run_number` TEXT NULL,
  `commit` TEXT NULL,
  `result` TEXT NULL,
  `security_result` TEXT NULL,
  `artifact` TEXT NULL,
  `checksum` TEXT NULL,
  `evidence` TEXT NULL,
  `notes` TEXT NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='构建与安全检查';

-- biz_buildruns.files
CREATE TABLE `biz_buildruns_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_buildruns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='构建与安全检查的files明细';

-- biz_buildruns.memberIds
CREATE TABLE `biz_buildruns_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_buildruns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='构建与安全检查的memberIds明细';

-- biz_buildruns.history
CREATE TABLE `biz_buildruns_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_buildruns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='构建与安全检查的history明细';

-- biz_buildruns.assignmentHistory
CREATE TABLE `biz_buildruns_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_buildruns` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='构建与安全检查的assignmentHistory明细';

-- biz_environments
CREATE TABLE `biz_environments` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `category` TEXT NULL,
  `address` TEXT NULL,
  `configuration` TEXT NULL,
  `monitoring_url` TEXT NULL,
  `recovery` TEXT NULL,
  `notes` TEXT NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='环境配置';

-- biz_environments.files
CREATE TABLE `biz_environments_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_environments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='环境配置的files明细';

-- biz_environments.memberIds
CREATE TABLE `biz_environments_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_environments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='环境配置的memberIds明细';

-- biz_environments.history
CREATE TABLE `biz_environments_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_environments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='环境配置的history明细';

-- biz_environments.assignmentHistory
CREATE TABLE `biz_environments_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_environments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='环境配置的assignmentHistory明细';

-- biz_deployments
CREATE TABLE `biz_deployments` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `release_id` BIGINT UNSIGNED NULL,
  `build_id` BIGINT UNSIGNED NULL,
  `environment_id` BIGINT UNSIGNED NULL,
  `due_date` DATE NULL,
  `procedure` TEXT NULL,
  `rollback` TEXT NULL,
  `execution` TEXT NULL,
  `verification` TEXT NULL,
  `rollback_result` TEXT NULL,
  `notes` TEXT NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='部署与回滚记录';

-- biz_deployments.files
CREATE TABLE `biz_deployments_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_deployments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='部署与回滚记录的files明细';

-- biz_deployments.memberIds
CREATE TABLE `biz_deployments_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_deployments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='部署与回滚记录的memberIds明细';

-- biz_deployments.history
CREATE TABLE `biz_deployments_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_deployments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='部署与回滚记录的history明细';

-- biz_deployments.assignmentHistory
CREATE TABLE `biz_deployments_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_deployments` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='部署与回滚记录的assignmentHistory明细';

-- biz_incidents
CREATE TABLE `biz_incidents` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `release_id` BIGINT UNSIGNED NULL,
  `environment_id` BIGINT UNSIGNED NULL,
  `severity` TEXT NULL,
  `occurred_at` DATETIME(3) NULL,
  `impact` TEXT NULL,
  `recovery` TEXT NULL,
  `root_cause` TEXT NULL,
  `resolution` TEXT NULL,
  `improvement_id` BIGINT UNSIGNED NULL,
  `notes` TEXT NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='线上故障';

-- biz_incidents.files
CREATE TABLE `biz_incidents_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_incidents` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='线上故障的files明细';

-- biz_incidents.memberIds
CREATE TABLE `biz_incidents_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_incidents` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='线上故障的memberIds明细';

-- biz_incidents.history
CREATE TABLE `biz_incidents_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_incidents` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='线上故障的history明细';

-- biz_incidents.assignmentHistory
CREATE TABLE `biz_incidents_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_incidents` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='线上故障的assignmentHistory明细';

-- biz_techdebts
CREATE TABLE `biz_techdebts` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `priority` TEXT NULL,
  `impact` TEXT NULL,
  `solution` TEXT NULL,
  `due_date` DATE NULL,
  `task_id` BIGINT UNSIGNED NULL,
  `result` TEXT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='技术债';

-- biz_techdebts.files
CREATE TABLE `biz_techdebts_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_techdebts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='技术债的files明细';

-- biz_techdebts.memberIds
CREATE TABLE `biz_techdebts_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_techdebts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='技术债的memberIds明细';

-- biz_techdebts.history
CREATE TABLE `biz_techdebts_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_techdebts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='技术债的history明细';

-- biz_techdebts.assignmentHistory
CREATE TABLE `biz_techdebts_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_techdebts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='技术债的assignmentHistory明细';

-- biz_improvements
CREATE TABLE `biz_improvements` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `source` TEXT NULL,
  `iteration_id` BIGINT UNSIGNED NULL,
  `task_id` BIGINT UNSIGNED NULL,
  `problem` TEXT NULL,
  `target` TEXT NULL,
  `due_date` DATE NULL,
  `result` TEXT NULL,
  `notes` TEXT NULL,
  `product_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='研发改进';

-- biz_improvements.files
CREATE TABLE `biz_improvements_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_improvements` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='研发改进的files明细';

-- biz_improvements.memberIds
CREATE TABLE `biz_improvements_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_improvements` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='研发改进的memberIds明细';

-- biz_improvements.history
CREATE TABLE `biz_improvements_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_improvements` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='研发改进的history明细';

-- biz_improvements.assignmentHistory
CREATE TABLE `biz_improvements_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_improvements` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='研发改进的assignmentHistory明细';

-- biz_changes.milestoneIds
CREATE TABLE `biz_changes_milestone_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_changes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：变更管理主表的milestoneIds明细';

-- biz_changes.taskIds
CREATE TABLE `biz_changes_task_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_changes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：变更管理主表的taskIds明细';

-- biz_changes.researchTaskIds
CREATE TABLE `biz_changes_research_task_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_changes` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='业务管理：变更管理主表的researchTaskIds明细';

-- biz_projectinitiations
CREATE TABLE `biz_projectinitiations` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `project_kind` TEXT NULL,
  `objectives` TEXT NULL,
  `criteria` TEXT NULL,
  `stakeholders` TEXT NULL,
  `resources` TEXT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='项目立项';

-- biz_projectinitiations.files
CREATE TABLE `biz_projectinitiations_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_projectinitiations` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='项目立项的files明细';

-- biz_projectinitiations.memberIds
CREATE TABLE `biz_projectinitiations_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_projectinitiations` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='项目立项的memberIds明细';

-- biz_projectinitiations.history
CREATE TABLE `biz_projectinitiations_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_projectinitiations` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='项目立项的history明细';

-- biz_projectinitiations.assignmentHistory
CREATE TABLE `biz_projectinitiations_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_projectinitiations` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='项目立项的assignmentHistory明细';

-- biz_projectinitiations.baseline
CREATE TABLE `biz_projectinitiations_baseline` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `scope` TEXT NULL,
  `start_date` DATE NULL,
  `end_date` DATE NULL,
  `budget` DECIMAL(24,6) NULL,
  `customer_id` TEXT NULL,
  `contract_id` TEXT NULL,
  `project_manager_id` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_projectinitiations` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='项目立项的baseline明细';

-- biz_operationhandovers
CREATE TABLE `biz_operationhandovers` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `acceptance_id` BIGINT UNSIGNED NULL,
  `receiver_id` BIGINT UNSIGNED NULL,
  `environment` TEXT NULL,
  `documents` TEXT NULL,
  `training` TEXT NULL,
  `service_start` DATE NULL,
  `service_end` DATE NULL,
  `service_level` TEXT NULL,
  `support_id` BIGINT UNSIGNED NULL,
  `residuals` TEXT NULL,
  `due_date` DATE NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='运维交接';

-- biz_operationhandovers.files
CREATE TABLE `biz_operationhandovers_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_operationhandovers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='运维交接的files明细';

-- biz_operationhandovers.memberIds
CREATE TABLE `biz_operationhandovers_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_operationhandovers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='运维交接的memberIds明细';

-- biz_operationhandovers.history
CREATE TABLE `biz_operationhandovers_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_operationhandovers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='运维交接的history明细';

-- biz_operationhandovers.assignmentHistory
CREATE TABLE `biz_operationhandovers_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_operationhandovers` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='运维交接的assignmentHistory明细';

-- biz_projectcloseouts
CREATE TABLE `biz_projectcloseouts` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `outcome` TEXT NULL,
  `actual_cost` DECIMAL(24,6) NULL,
  `variance` TEXT NULL,
  `lessons` TEXT NULL,
  `receivable_plan` TEXT NULL,
  `collection_owner_id` BIGINT UNSIGNED NULL,
  `due_date` DATE NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='结项与复盘';

-- biz_projectcloseouts.files
CREATE TABLE `biz_projectcloseouts_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_projectcloseouts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='结项与复盘的files明细';

-- biz_projectcloseouts.memberIds
CREATE TABLE `biz_projectcloseouts_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_projectcloseouts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='结项与复盘的memberIds明细';

-- biz_projectcloseouts.history
CREATE TABLE `biz_projectcloseouts_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_projectcloseouts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='结项与复盘的history明细';

-- biz_projectcloseouts.assignmentHistory
CREATE TABLE `biz_projectcloseouts_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_projectcloseouts` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='结项与复盘的assignmentHistory明细';

-- biz_deliveryissues
CREATE TABLE `biz_deliveryissues` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(191) NULL,
  `owner_id` BIGINT UNSIGNED NULL,
  `dept_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NULL,
  `created_by` TEXT NULL,
  `assignee_id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `version` DECIMAL(24,6) NULL,
  `updated_at` DATETIME(3) NULL,
  `request_id` VARCHAR(64) NULL,
  `request_hash` CHAR(64) NULL,
  `project_id` BIGINT UNSIGNED NULL,
  `risk_id` BIGINT UNSIGNED NULL,
  `severity` TEXT NULL,
  `impact` TEXT NULL,
  `resolution` TEXT NULL,
  `closure_evidence` TEXT NULL,
  `due_date` DATE NULL,
  `notes` TEXT NULL,
  UNIQUE KEY (tenant_id, id),
  KEY (`tenant_id`),
  KEY (`owner_id`),
  KEY (`dept_id`),
  KEY (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='交付问题';

-- biz_deliveryissues.files
CREATE TABLE `biz_deliveryissues_files` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `id` VARCHAR(191) NULL,
  `name` VARCHAR(255) NULL,
  `size` DECIMAL(24,6) NULL,
  `file_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_deliveryissues` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='交付问题的files明细';

-- biz_deliveryissues.memberIds
CREATE TABLE `biz_deliveryissues_member_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_deliveryissues` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='交付问题的memberIds明细';

-- biz_deliveryissues.history
CREATE TABLE `biz_deliveryissues_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `note` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_deliveryissues` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='交付问题的history明细';

-- biz_deliveryissues.assignmentHistory
CREATE TABLE `biz_deliveryissues_assignment_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `from` TEXT NULL,
  `to` TEXT NULL,
  `from_name` TEXT NULL,
  `to_name` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_deliveryissues` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='交付问题的assignmentHistory明细';

-- biz_releases.defectIds
CREATE TABLE `biz_releases_defect_ids` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `item_id` BIGINT UNSIGNED NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `biz_releases` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='版本发布关联缺陷明细';

-- fin_partner.notesLog
CREATE TABLE `fin_partner_notes_log` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_partner` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务基础资料办理说明';

-- fin_account.notesLog
CREATE TABLE `fin_account_notes_log` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_account` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务基础资料办理说明';

-- fin_subject.history
CREATE TABLE `fin_subject_history` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  `actor_id` VARCHAR(191) NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_subject` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务基础资料操作历史';

-- fin_subject.notesLog
CREATE TABLE `fin_subject_notes_log` (
  `row_key` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `parent_key` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT UNSIGNED NOT NULL,
  CHECK (row_key BETWEEN 10000000000000000 AND 9223372036854775807),
  `at` DATETIME(3) NULL,
  `note` TEXT NULL,
  `actor` TEXT NULL,
  `action` TEXT NULL,
  UNIQUE KEY (`parent_key`, `sort_order`),
  FOREIGN KEY (parent_key) REFERENCES `fin_subject` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='财务基础资料办理说明';

CREATE TABLE relational_schema (id BIGINT UNSIGNED NOT NULL PRIMARY KEY CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807), singleton_key TINYINT NOT NULL DEFAULT 1 UNIQUE, version INT NOT NULL, fingerprint CHAR(64) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='系统：数据库结构版本与字段映射指纹';

INSERT INTO relational_schema (id,singleton_key,version,fingerprint) VALUES (915171223472709632,1,12,'90e2c032a20a69d7848caed9af2a4c973c77f33fcdc30335edcfb8c826c2cad3');

CREATE TABLE storage_revision (id BIGINT UNSIGNED NOT NULL PRIMARY KEY CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807), singleton_key TINYINT NOT NULL DEFAULT 1 UNIQUE, revision BIGINT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='系统：数据提交版本号，用于跨连接缓存刷新';

INSERT INTO storage_revision (id,singleton_key,revision) VALUES (915171223472709633,1,0);

CREATE TABLE migration_reference_issues (id BIGINT UNSIGNED NOT NULL PRIMARY KEY CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807), table_name VARCHAR(191) NOT NULL, record_id BIGINT UNSIGNED NULL, column_name VARCHAR(191) NOT NULL, target_table VARCHAR(191) NOT NULL, missing_id BIGINT UNSIGNED NULL, missing_legacy_key VARCHAR(191) NULL, UNIQUE KEY (table_name, record_id, column_name)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='迁移维护：历史失效引用登记及原始标识；约束豁免依据';

CREATE TABLE record_keys (id BIGINT UNSIGNED NOT NULL PRIMARY KEY CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807), business_key VARCHAR(512) NOT NULL UNIQUE, record_id BIGINT UNSIGNED NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='系统：幂等业务键与雪花记录 ID 对照，防止重复生成通知等记录';

-- Session token and refresh token contain SHA-256 digests, not raw tokens.
-- Expiry values are Unix timestamps in milliseconds, as used by Date.now().
CREATE TABLE `sessions` (
  id BIGINT UNSIGNED NOT NULL PRIMARY KEY CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `token` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  `refresh` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `userId` BIGINT UNSIGNED NOT NULL,
  `expires` BIGINT NOT NULL,
  `refreshExpires` BIGINT NOT NULL,
  UNIQUE KEY `uq_sessions_refresh` (`refresh`),
  KEY `idx_sessions_user` (`userId`),
  KEY `idx_sessions_refresh_expiry` (`refreshExpires`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='系统：登录会话；保存令牌摘要、账号关联及过期时间';

CREATE TABLE `login_attempts` (
  id BIGINT UNSIGNED NOT NULL PRIMARY KEY CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `key` VARCHAR(255) NOT NULL UNIQUE,
  `count` INT NOT NULL,
  `until` BIGINT NOT NULL,
  KEY `idx_login_attempts_until` (`until`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='安全：登录失败次数与临时锁定';

-- Preserve the ISO timestamp string generated by the existing application.
CREATE TABLE `audit` (
  id BIGINT UNSIGNED NOT NULL PRIMARY KEY CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `time` VARCHAR(32) NOT NULL,
  `tenantId` VARCHAR(255) NOT NULL,
  `actor` VARCHAR(255) NOT NULL,
  `action` TEXT NOT NULL,
  `target` TEXT NOT NULL,
  `detail` TEXT NOT NULL,
  KEY `idx_audit_tenant_id` (`tenantId`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='审计：用户操作与访问拒绝日志';

CREATE TABLE `module_migrations` (
  id BIGINT UNSIGNED NOT NULL PRIMARY KEY CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  migration_key VARCHAR(255) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='系统：已执行的业务升级标记，防止重复初始化';

-- Tenant-scoped option dictionaries. Contract types use dict_type='contract_type'.
CREATE TABLE `data_dictionary_items` (
  id BIGINT UNSIGNED NOT NULL PRIMARY KEY CHECK (id BETWEEN 10000000000000000 AND 9223372036854775807),
  `tenant_id` VARCHAR(255) NOT NULL,
  `dict_type` VARCHAR(64) NOT NULL,
  `item_value` VARCHAR(128) NOT NULL,
  `item_label` VARCHAR(128) NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` VARCHAR(32) NOT NULL,
  `updated_at` VARCHAR(32) NOT NULL,
  UNIQUE KEY `uq_data_dictionary_item` (`tenant_id`, `dict_type`, `item_value`),
  KEY `idx_data_dictionary_type` (`tenant_id`, `dict_type`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin COMMENT='基础数据：租户业务字典选项（类型、编码、名称及排序）';


ALTER TABLE `users` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `departments` ADD FOREIGN KEY (tenant_id,`parent_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `documents` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `documents` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `customers` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `customers` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `projects` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `projects` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `projects` ADD FOREIGN KEY (tenant_id,`customer_id`) REFERENCES `customers` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `employees` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `employees` ADD FOREIGN KEY (tenant_id,`grade_id`) REFERENCES `oa_job_grade` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `employees` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `attendance` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `attendance` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `leave_requests` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `leave_requests` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `payroll_grade_standard` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `payroll_grade_standard` ADD FOREIGN KEY (tenant_id,`grade_id`) REFERENCES `oa_job_grade` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_supplies` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_supplies` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_invoice` ADD FOREIGN KEY (tenant_id,`bill_id`) REFERENCES `fin_bill` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_invoice` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_invoice` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_invoice` ADD FOREIGN KEY (tenant_id,`partner_id`) REFERENCES `fin_partner` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `training_exam` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `training_exam` ADD FOREIGN KEY (tenant_id,`paper_id`) REFERENCES `training_paper` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `training_exam` ADD FOREIGN KEY (tenant_id,`training_id`) REFERENCES `oa_training` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `office_event` ADD FOREIGN KEY (tenant_id,`bill_id`) REFERENCES `fin_bill` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_handovers` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_handovers` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_training` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_training` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_assets` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_assets` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_journal` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_journal` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_performance_standard` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_performance_standard` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_rooms` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_rooms` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `payroll_profile` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `payroll_profile` ADD FOREIGN KEY (tenant_id,`grade_id`) REFERENCES `oa_job_grade` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `payroll_profile` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `payroll_profile` ADD FOREIGN KEY (tenant_id,`employee_id`) REFERENCES `employees` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_suppliers` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_suppliers` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_statement` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_statement` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_statement` ADD FOREIGN KEY (tenant_id,`account_id`) REFERENCES `fin_account` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `training_attempt` ADD FOREIGN KEY (tenant_id,`exam_id`) REFERENCES `training_exam` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `training_attempt` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `training_attempt` ADD FOREIGN KEY (tenant_id,`employee_id`) REFERENCES `employees` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `training_attempt` ADD FOREIGN KEY (tenant_id,`training_id`) REFERENCES `oa_training` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_partner` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_partner` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_sealregister` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_sealregister` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_bill` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_bill` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_bill` ADD FOREIGN KEY (tenant_id,`partner_id`) REFERENCES `fin_partner` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `training_paper` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_purchases` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_purchases` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_meetings` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_meetings` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `training_report` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `training_report` ADD FOREIGN KEY (tenant_id,`employee_id`) REFERENCES `employees` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `training_report` ADD FOREIGN KEY (tenant_id,`training_id`) REFERENCES `oa_training` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_account` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_account` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_budget` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_budget` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_payment` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_payment` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_payment` ADD FOREIGN KEY (tenant_id,`account_id`) REFERENCES `fin_account` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_payment` ADD FOREIGN KEY (tenant_id,`partner_id`) REFERENCES `fin_partner` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_contract` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_contract` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_contract` ADD FOREIGN KEY (tenant_id,`employee_id`) REFERENCES `employees` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_services` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_services` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_officecontracts` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_officecontracts` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_performance` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_performance` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_performance` ADD FOREIGN KEY (tenant_id,`employee_id`) REFERENCES `employees` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_payments` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_payments` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_officedocuments` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_officedocuments` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_seals` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_seals` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_period` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_period` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `employee_change` ADD FOREIGN KEY (tenant_id,`employee_id`) REFERENCES `employees` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_subject` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `fin_subject` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_job_grade` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_job_grade` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_notice` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_notice` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_offboarding` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_offboarding` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_onboarding` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_onboarding` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_organization` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_organization` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_payroll` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_payroll` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_recruitment` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_recruitment` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_recruitment` ADD FOREIGN KEY (tenant_id,`employee_id`) REFERENCES `employees` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_report` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_report` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_self_service` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `oa_self_service` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `user_notification` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `user_notification` ADD FOREIGN KEY (tenant_id,`exam_id`) REFERENCES `training_exam` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `attachments` ADD FOREIGN KEY (tenant_id,`training_id`) REFERENCES `oa_training` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `attachments` ADD FOREIGN KEY (tenant_id,`training_report_id`) REFERENCES `training_report` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `attachments` ADD FOREIGN KEY (tenant_id,`employee_id`) REFERENCES `employees` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `attachments` ADD FOREIGN KEY (tenant_id,`payroll_batch_id`) REFERENCES `payroll_batch` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_contracts` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_contracts` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_contracts` ADD FOREIGN KEY (tenant_id,`customer_id`) REFERENCES `customers` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_opportunities` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_opportunities` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_opportunities` ADD FOREIGN KEY (tenant_id,`customer_id`) REFERENCES `customers` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_quotes` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_quotes` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_quotes` ADD FOREIGN KEY (tenant_id,`customer_id`) REFERENCES `customers` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_requisitions` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_requisitions` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_collections` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_collections` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_collections` ADD FOREIGN KEY (tenant_id,`project_id`) REFERENCES `projects` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_requirements` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_requirements` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_requirements` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_milestones` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_milestones` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_milestones` ADD FOREIGN KEY (tenant_id,`project_id`) REFERENCES `projects` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_risks` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_risks` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_risks` ADD FOREIGN KEY (tenant_id,`project_id`) REFERENCES `projects` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_expenses` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_expenses` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_invoices` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_invoices` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_budgets` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_budgets` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_tasks` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_tasks` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_tasks` ADD FOREIGN KEY (tenant_id,`iteration_id`) REFERENCES `biz_iterations` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_tasks` ADD FOREIGN KEY (tenant_id,`design_id`) REFERENCES `biz_techdesigns` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_tasks` ADD FOREIGN KEY (tenant_id,`depends_on_id`) REFERENCES `biz_tasks` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_tasks` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_releases` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_releases` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_releases` ADD FOREIGN KEY (tenant_id,`deployment_id`) REFERENCES `biz_deployments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_releases` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_testcases` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_testcases` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_testcases` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_testruns` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_testruns` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_testruns` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_defects` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_defects` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_defects` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_acceptances` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_acceptances` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_acceptances` ADD FOREIGN KEY (tenant_id,`project_id`) REFERENCES `projects` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_changes` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_changes` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_changes` ADD FOREIGN KEY (tenant_id,`project_id`) REFERENCES `projects` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_deliverytasks` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_deliverytasks` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_deliverytasks` ADD FOREIGN KEY (tenant_id,`project_id`) REFERENCES `projects` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_contractamendments` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_contractamendments` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_leads` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_leads` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_salesactivities` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_salesactivities` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_salesactivities` ADD FOREIGN KEY (tenant_id,`customer_id`) REFERENCES `customers` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_customercare` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_customercare` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_customercare` ADD FOREIGN KEY (tenant_id,`customer_id`) REFERENCES `customers` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_salestargets` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_salestargets` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_salesproducts` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_salesproducts` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_priceplans` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_priceplans` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_discountrequests` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_discountrequests` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_saleshandoffs` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_saleshandoffs` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_saleshandoffs` ADD FOREIGN KEY (tenant_id,`project_id`) REFERENCES `projects` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productportfolio` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productportfolio` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productroadmaps` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productroadmaps` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productroadmaps` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_userresearch` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_userresearch` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_userresearch` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_competitoranalyses` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_competitoranalyses` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_competitoranalyses` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productfeedback` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productfeedback` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productfeedback` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productfeedback` ADD FOREIGN KEY (tenant_id,`requirement_id`) REFERENCES `biz_requirements` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productdocs` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productdocs` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productdocs` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productdocs` ADD FOREIGN KEY (tenant_id,`requirement_id`) REFERENCES `biz_requirements` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productprototypes` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productprototypes` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productprototypes` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productprototypes` ADD FOREIGN KEY (tenant_id,`requirement_id`) REFERENCES `biz_requirements` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productreviews` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productreviews` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productreviews` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productreviews` ADD FOREIGN KEY (tenant_id,`requirement_id`) REFERENCES `biz_requirements` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productreviews` ADD FOREIGN KEY (tenant_id,`prd_id`) REFERENCES `biz_productdocs` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productreviews` ADD FOREIGN KEY (tenant_id,`prototype_id`) REFERENCES `biz_productprototypes` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_producthandoffs` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_producthandoffs` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_producthandoffs` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_producthandoffs` ADD FOREIGN KEY (tenant_id,`requirement_id`) REFERENCES `biz_requirements` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_producthandoffs` ADD FOREIGN KEY (tenant_id,`review_id`) REFERENCES `biz_productreviews` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productexperiments` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productexperiments` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productexperiments` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productexperiments` ADD FOREIGN KEY (tenant_id,`requirement_id`) REFERENCES `biz_requirements` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productretrospectives` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productretrospectives` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productretrospectives` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_productretrospectives` ADD FOREIGN KEY (tenant_id,`experiment_id`) REFERENCES `biz_productexperiments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_iterations` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_iterations` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_iterations` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_iterations` ADD FOREIGN KEY (tenant_id,`release_id`) REFERENCES `biz_releases` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_techdesigns` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_techdesigns` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_techdesigns` ADD FOREIGN KEY (tenant_id,`requirement_id`) REFERENCES `biz_requirements` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_techdesigns` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_codereviews` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_codereviews` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_codereviews` ADD FOREIGN KEY (tenant_id,`task_id`) REFERENCES `biz_tasks` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_codereviews` ADD FOREIGN KEY (tenant_id,`design_id`) REFERENCES `biz_techdesigns` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_codereviews` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_buildruns` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_buildruns` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_buildruns` ADD FOREIGN KEY (tenant_id,`release_id`) REFERENCES `biz_releases` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_buildruns` ADD FOREIGN KEY (tenant_id,`review_id`) REFERENCES `biz_codereviews` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_buildruns` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_environments` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_environments` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_environments` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_deployments` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_deployments` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_deployments` ADD FOREIGN KEY (tenant_id,`release_id`) REFERENCES `biz_releases` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_deployments` ADD FOREIGN KEY (tenant_id,`build_id`) REFERENCES `biz_buildruns` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_deployments` ADD FOREIGN KEY (tenant_id,`environment_id`) REFERENCES `biz_environments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_deployments` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_incidents` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_incidents` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_incidents` ADD FOREIGN KEY (tenant_id,`release_id`) REFERENCES `biz_releases` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_incidents` ADD FOREIGN KEY (tenant_id,`environment_id`) REFERENCES `biz_environments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_incidents` ADD FOREIGN KEY (tenant_id,`improvement_id`) REFERENCES `biz_improvements` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_incidents` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_techdebts` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_techdebts` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_techdebts` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_techdebts` ADD FOREIGN KEY (tenant_id,`task_id`) REFERENCES `biz_tasks` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_improvements` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_improvements` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_improvements` ADD FOREIGN KEY (tenant_id,`iteration_id`) REFERENCES `biz_iterations` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_improvements` ADD FOREIGN KEY (tenant_id,`task_id`) REFERENCES `biz_tasks` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_improvements` ADD FOREIGN KEY (tenant_id,`product_id`) REFERENCES `biz_productportfolio` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_projectinitiations` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_projectinitiations` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_projectinitiations` ADD FOREIGN KEY (tenant_id,`project_id`) REFERENCES `projects` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_operationhandovers` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_operationhandovers` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_operationhandovers` ADD FOREIGN KEY (tenant_id,`project_id`) REFERENCES `projects` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_projectcloseouts` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_projectcloseouts` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_projectcloseouts` ADD FOREIGN KEY (tenant_id,`project_id`) REFERENCES `projects` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_deliveryissues` ADD FOREIGN KEY (tenant_id,`owner_id`) REFERENCES `users` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_deliveryissues` ADD FOREIGN KEY (tenant_id,`dept_id`) REFERENCES `departments` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `biz_deliveryissues` ADD FOREIGN KEY (tenant_id,`project_id`) REFERENCES `projects` (tenant_id,id) ON DELETE RESTRICT;

ALTER TABLE `user_roles` ADD FOREIGN KEY (`role_id`) REFERENCES `roles` (id) ON DELETE RESTRICT;

ALTER TABLE `biz_releases_defect_ids` ADD FOREIGN KEY (`item_id`) REFERENCES `biz_defects` (id) ON DELETE RESTRICT;
