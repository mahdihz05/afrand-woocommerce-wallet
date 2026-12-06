<?php
require __DIR__ . '/php_faraz_admin_contract.php';

class FixtureDB extends AdminDB {
    public $db;
    public $ids;

    function __construct() {
        $this->db = new PDO('sqlite::memory:');
        $this->db->sqliteCreateFunction('GREATEST', 'max', 2);
        $this->db->exec("CREATE TABLE wp_users (ID INTEGER, display_name TEXT, user_login TEXT);
            CREATE TABLE wp_usermeta (user_id INTEGER, meta_key TEXT, meta_value TEXT);
            CREATE TABLE wp_farazsms_user_wallet (user_id INTEGER, amount NUMERIC, used_amount NUMERIC, status TEXT, created_at TEXT, expires_at TEXT);
            INSERT INTO wp_users VALUES (1,'Zara','z'),(2,'Ali','a'),(3,'Maryam','m'),(4,'Ali','aa'),(5,'Sara','s');
            INSERT INTO wp_farazsms_user_wallet VALUES
                (1,100,60,'active','2026-10-25',NULL),
                (2,80,0,'active','2026-10-27',NULL),
                (3,1000,0,'active','2026-10-23','2026-11-02'),
                (3,800,0,'disabled','2026-11-02',NULL),
                (4,90,90,'active','2026-10-20',NULL),
                (5,301,0,'active','2026-10-24','2026-11-03 12:00:00');");
    }

    function get_var($sql) {
        return $this->db->query($sql)->fetchColumn();
    }

    function get_results($sql) {
        $rows = $this->db->query($sql)->fetchAll(PDO::FETCH_OBJ);
        $this->ids = array_map('intval', wp_list_pluck($rows, 'ID'));
        return $rows;
    }
}

$wpdb = new FixtureDB();
$expectations = array(
    'balance' => array(2, 1, 5, 4, 3),
    'activity' => array(3, 2, 1, 5, 4),
    'name' => array(4, 2, 3, 5, 1),
);
foreach ($expectations as $sort => $expected) {
    render_admin(array('sort' => $sort));
    check($wpdb->ids === $expected, $sort . ' actual SQL row order');
}
$wpdb->db->exec("UPDATE wp_users SET display_name = 'Match' WHERE ID IN (1,2,4,5)");
for ($id = 6; $id <= 25; $id++) {
    $wpdb->db->exec("INSERT INTO wp_users VALUES ($id, 'Match', 'extra')");
}
render_admin(array('sort' => 'balance', 's' => 'Match'));
check(count($wpdb->ids) === 20 && array_slice($wpdb->ids, 0, 3) === array(2, 1, 25), 'Sort applied globally before page limit');
render_admin(array('sort' => 'balance', 's' => 'Match', 'paged' => 2));
check($wpdb->ids === array(7, 6, 5, 4), 'Search and balance order survive pagination');
$wpdb->db->exec('DELETE FROM wp_farazsms_user_wallet WHERE user_id = 5');
render_admin(array('sort' => 'activity', 's' => 'Match'));
check(array_slice($wpdb->ids, 0, 3) === array(2, 1, 4), 'Users without transactions sort after dated transactions');
echo "PASS: executed all three SQL orderings, search, pagination, expired/used balances, activity without transactions\n";
