<?php
require __DIR__.'/php_faraz_admin_contract.php';
function wp_verify_nonce($nonce, $action) { return hash_equals($action, $nonce); }
function clean_user_cache($id) { $GLOBALS['cleared'][]=$id; }
class LedgerDB extends AdminDB {
    public $sql;
    public $race = false;
    public $description_type = 'text';
    function __construct() {
        $this->sql = new PDO('sqlite::memory:');
        $this->sql->exec("CREATE TABLE wp_farazsms_user_wallet (id INT, user_id INT, amount NUMERIC, used_amount NUMERIC, status TEXT, expires_at TEXT, description TEXT);
            INSERT INTO wp_farazsms_user_wallet VALUES
            (1,11,100,35,'active',NULL,'Order'),
            (2,11,60,0,'active','2026-10-31 00:00:00','Old'),
            (3,11,40,0,'active',NULL,'Concurrent'),
            (4,12,100,0,'active',NULL,'Other user'),
            (5,11,120,0,'active',NULL,'Available');");
    }
    function get_row($sql) {
        if (strpos($sql, 'SHOW COLUMNS') === 0) return (object) array('Type' => $this->description_type);
        return $this->sql->query($sql)->fetch(PDO::FETCH_OBJ);
    }
    function prepare($sql,...$args) {
        // SQLite only implements BINARY as a collation, not a MySQL cast.
        return parent::prepare(str_replace('BINARY ', '', $sql), ...$args);
    }
    function query($sql) {
        if ($this->race) $this->sql->exec('UPDATE wp_farazsms_user_wallet SET used_amount=7 WHERE id=3');
        return $this->sql->exec($sql);
    }
    function credit($id) {
        return $this->get_row('SELECT * FROM wp_farazsms_user_wallet WHERE id='.(int)$id);
    }
}
$wpdb=new LedgerDB(); $cleared=array();
$handler=new ReflectionMethod('Afrand_Faraz_Wallet_Admin','remove_unused_amount');
$nonce=new ReflectionMethod('Afrand_Faraz_Wallet_Admin','removal_nonce');
$token = function($id) use ($nonce,$wpdb) { return $nonce->invoke(null,11,$wpdb->credit($id)); };
check(!$handler->invoke(null,11,1,'bad'), 'Unauthenticated removal');
check(!$handler->invoke(null,11,4,$token(4)), 'Cross-account removal');
check(!$handler->invoke(null,11,2,$token(2)), 'Expired credit was written');
$old_token=$token(1);
$wpdb->description_type='varchar(12)';
check(!$handler->invoke(null,11,1,$old_token) && $wpdb->credit(1)->description==='Order', 'Existing description could be truncated');
$wpdb->description_type='text';
check($handler->invoke(null,11,1,$old_token), 'Unused amount not removed');
$row=$wpdb->credit(1);
check((int)$row->amount===35 && (int)$row->used_amount===35 && $row->description==='Order [AFRAND-REMOVED:100]', 'Consumed amount or original record lost');
check($wpdb->sql->query('SELECT SUM(amount-used_amount) FROM wp_farazsms_user_wallet WHERE id=1')->fetchColumn()===0, 'Nonzero after removal');
$wpdb->sql->exec('UPDATE wp_farazsms_user_wallet SET used_amount=5 WHERE id=1');
check(!$handler->invoke(null,11,1,$old_token) && (int)$wpdb->credit(1)->used_amount===5, 'Old form removed a later refund');
check($handler->invoke(null,11,1,$token(1)), 'Fresh request after a refund failed');
check($wpdb->credit(1)->description==='Order [AFRAND-REMOVED:100]' && (int)$wpdb->credit(1)->amount===5, 'Audit overwritten or refund wrong');
check($handler->invoke(null,11,5,$token(5)) && (int)$wpdb->credit(5)->amount===0, 'Full unspent credit not removed');
$wpdb->race=true;
check(!$handler->invoke(null,11,3,$token(3)) && (int)$wpdb->credit(3)->amount===40, 'Concurrent debit overwritten');
check($cleared===array(11,11,11), 'Cache cleared unexpectedly');
echo "PASS: removal permissions, expiry, partial use, later refund, replay, concurrent debit and original credit history
";
