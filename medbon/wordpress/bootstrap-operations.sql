-- Fresh installations only. Select the destination WordPress database.
-- Replace wp_ in the table name with the actual per-site WordPress prefix.
-- Creates only the bridge operation journal. The Faraz plugin owns its wallet tables.

CREATE TABLE IF NOT EXISTS `wp_afrand_faraz_wallet_operations` (
    operation_key varchar(64) NOT NULL,
    fingerprint varchar(64) NOT NULL,
    state varchar(20) NOT NULL,
    result_json longtext NULL,
    sms_state varchar(20) NOT NULL DEFAULT 'legacy',
    sms_json longtext NULL,
    created_at datetime NOT NULL,
    updated_at datetime NOT NULL,
    PRIMARY KEY (operation_key),
    KEY sms_pending (sms_state, updated_at)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4;
