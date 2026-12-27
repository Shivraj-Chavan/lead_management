-- Biz360 Lead Management Database Schema (MySQL 8+)

CREATE TABLE IF NOT EXISTS sys_users (
  id VARCHAR(64) PRIMARY KEY,
  email VARCHAR(191) NOT NULL UNIQUE,
  name VARCHAR(191) NOT NULL,
  avatar TEXT NULL,
  phone VARCHAR(64) NULL,
  password_hash VARCHAR(255) NULL,
  global_role VARCHAR(32) DEFAULT 'USER',
  status VARCHAR(32) DEFAULT 'ACTIVE',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sys_businesses (
  id VARCHAR(64) PRIMARY KEY,
  owner_id VARCHAR(64) NOT NULL,
  name VARCHAR(191) NOT NULL,
  slug VARCHAR(191) NOT NULL,
  logo TEXT NULL,
  timezone VARCHAR(64) DEFAULT 'Asia/Kolkata',
  status VARCHAR(32) DEFAULT 'ACTIVE',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_biz_owner (owner_id),
  INDEX idx_biz_slug (slug)
);

CREATE TABLE IF NOT EXISTS sys_business_members (
  id VARCHAR(64) PRIMARY KEY,
  business_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  role VARCHAR(32) DEFAULT 'SALES',
  status VARCHAR(32) DEFAULT 'ACTIVE',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_biz_user (business_id, user_id),
  INDEX idx_member_user (user_id)
);

CREATE TABLE IF NOT EXISTS password_resets (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  email VARCHAR(191) NOT NULL,
  token VARCHAR(128) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pr_token (token),
  INDEX idx_pr_email (email)
);

CREATE TABLE IF NOT EXISTS lead_settings (
  id VARCHAR(64) PRIMARY KEY,
  business_id VARCHAR(64) NOT NULL UNIQUE,
  smtp_host VARCHAR(191) NULL,
  smtp_port INT DEFAULT 587,
  smtp_secure TINYINT(1) DEFAULT 0,
  smtp_user VARCHAR(191) NULL,
  smtp_pass VARCHAR(255) NULL,
  from_name VARCHAR(191) NULL,
  from_email VARCHAR(191) NULL,
  daily_email_limit INT DEFAULT 100,
  hot_threshold INT DEFAULT 60,
  warm_threshold INT DEFAULT 30,
  scoring_rules JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS lead_imports (
  id VARCHAR(64) PRIMARY KEY,
  business_id VARCHAR(64) NOT NULL,
  imported_by VARCHAR(64) NOT NULL,
  imported_by_name VARCHAR(191) NULL,
  file_name VARCHAR(255) NOT NULL,
  total_rows INT DEFAULT 0,
  imported_count INT DEFAULT 0,
  merged_count INT DEFAULT 0,
  skipped_count INT DEFAULT 0,
  invalid_count INT DEFAULT 0,
  dnc_blocked_count INT DEFAULT 0,
  status VARCHAR(32) DEFAULT 'COMPLETED',
  undone_at DATETIME NULL,
  undone_by VARCHAR(64) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_import_biz (business_id, created_at)
);

CREATE TABLE IF NOT EXISTS leads (
  id VARCHAR(64) PRIMARY KEY,
  business_id VARCHAR(64) NOT NULL,
  import_id VARCHAR(64) NULL,
  business_name VARCHAR(255) NOT NULL,
  category VARCHAR(191) NULL,
  address TEXT NULL,
  city VARCHAR(128) NULL,
  phone VARCHAR(64) NULL,
  phone_normalized VARCHAR(32) NULL,
  mobile_number VARCHAR(64) NULL,
  landline_number VARCHAR(64) NULL,
  phone_valid TINYINT(1) DEFAULT 1,
  email VARCHAR(191) NULL,
  email_valid TINYINT(1) DEFAULT 1,
  website VARCHAR(255) NULL,
  social_links JSON NULL,
  no_website TINYINT(1) DEFAULT 0,
  no_social_media TINYINT(1) DEFAULT 0,
  source VARCHAR(128) DEFAULT 'MapsLeads (Bing Maps)',
  tags JSON NULL,
  stage VARCHAR(32) DEFAULT 'New',
  score INT DEFAULT 0,
  priority VARCHAR(16) DEFAULT 'Cold',
  assigned_to VARCHAR(64) NULL,
  next_follow_up_date DATE NULL,
  lost_reason VARCHAR(255) NULL,
  lost_notes TEXT NULL,
  whatsapp_opt_in_status VARCHAR(32) DEFAULT 'NOT_ASKED',
  whatsapp_opt_in_date DATE NULL,
  whatsapp_opt_in_source VARCHAR(128) NULL,
  is_dnc TINYINT(1) DEFAULT 0,
  unsubscribed TINYINT(1) DEFAULT 0,
  email_bounced TINYINT(1) DEFAULT 0,
  unsubscribe_token VARCHAR(96) NULL,
  last_contacted_at DATETIME NULL,
  created_by VARCHAR(64) NULL,
  is_deleted TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_leads_biz (business_id, is_deleted),
  INDEX idx_leads_stage (business_id, stage),
  INDEX idx_leads_assigned (business_id, assigned_to),
  INDEX idx_leads_followup (business_id, next_follow_up_date),
  INDEX idx_leads_phone (business_id, phone_normalized),
  INDEX idx_leads_email (business_id, email),
  INDEX idx_leads_import (import_id),
  INDEX idx_leads_unsub (unsubscribe_token)
);

CREATE TABLE IF NOT EXISTS lead_activities (
  id VARCHAR(64) PRIMARY KEY,
  business_id VARCHAR(64) NOT NULL,
  lead_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NULL,
  user_name VARCHAR(191) NULL,
  type VARCHAR(32) NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NULL,
  metadata JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_act_lead (lead_id, created_at)
);

CREATE TABLE IF NOT EXISTS lead_files (
  id VARCHAR(64) PRIMARY KEY,
  business_id VARCHAR(64) NOT NULL,
  lead_id VARCHAR(64) NOT NULL,
  uploaded_by VARCHAR(64) NULL,
  uploaded_by_name VARCHAR(191) NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(128) NULL,
  size_bytes INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_files_lead (lead_id)
);

CREATE TABLE IF NOT EXISTS lead_saved_views (
  id VARCHAR(64) PRIMARY KEY,
  business_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  name VARCHAR(128) NOT NULL,
  filters JSON NOT NULL,
  is_shared TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_views_biz (business_id, user_id)
);

CREATE TABLE IF NOT EXISTS lead_templates (
  id VARCHAR(64) PRIMARY KEY,
  business_id VARCHAR(64) NOT NULL,
  channel VARCHAR(16) NOT NULL,
  name VARCHAR(191) NOT NULL,
  subject VARCHAR(255) NULL,
  body TEXT NOT NULL,
  created_by VARCHAR(64) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_tpl_biz (business_id, channel)
);

CREATE TABLE IF NOT EXISTS lead_sequences (
  id VARCHAR(64) PRIMARY KEY,
  business_id VARCHAR(64) NOT NULL,
  name VARCHAR(191) NOT NULL,
  description TEXT NULL,
  is_active TINYINT(1) DEFAULT 1,
  created_by VARCHAR(64) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_seq_biz (business_id)
);

CREATE TABLE IF NOT EXISTS lead_sequence_steps (
  id VARCHAR(64) PRIMARY KEY,
  sequence_id VARCHAR(64) NOT NULL,
  step_order INT NOT NULL,
  delay_days INT DEFAULT 0,
  subject VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_steps_seq (sequence_id, step_order)
);

CREATE TABLE IF NOT EXISTS lead_sequence_enrollments (
  id VARCHAR(64) PRIMARY KEY,
  business_id VARCHAR(64) NOT NULL,
  sequence_id VARCHAR(64) NOT NULL,
  lead_id VARCHAR(64) NOT NULL,
  enrolled_by VARCHAR(64) NULL,
  current_step_order INT DEFAULT 0,
  status VARCHAR(32) DEFAULT 'ACTIVE',
  stop_reason VARCHAR(191) NULL,
  next_send_at DATETIME NULL,
  last_sent_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_enr_biz_status (business_id, status, next_send_at),
  INDEX idx_enr_lead (lead_id)
);

CREATE TABLE IF NOT EXISTS lead_email_logs (
  id VARCHAR(64) PRIMARY KEY,
  business_id VARCHAR(64) NOT NULL,
  lead_id VARCHAR(64) NOT NULL,
  enrollment_id VARCHAR(64) NULL,
  to_email VARCHAR(191) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  status VARCHAR(32) DEFAULT 'SENT',
  error_message TEXT NULL,
  sent_date DATE NOT NULL,
  sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_email_daily (business_id, sent_date, status)
);

CREATE TABLE IF NOT EXISTS lead_dnc_list (
  id VARCHAR(64) PRIMARY KEY,
  business_id VARCHAR(64) NOT NULL,
  phone_normalized VARCHAR(32) NULL,
  email VARCHAR(191) NULL,
  business_name VARCHAR(255) NULL,
  reason VARCHAR(255) NULL,
  added_by VARCHAR(64) NULL,
  added_by_name VARCHAR(191) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_dnc_biz_phone (business_id, phone_normalized),
  INDEX idx_dnc_biz_email (business_id, email)
);
