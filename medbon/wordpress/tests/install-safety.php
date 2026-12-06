<?php
define('ABSPATH', __DIR__);
define('ARRAY_A','ARRAY_A');
function add_action($name,$callback,...$args){ $GLOBALS['hooks'][$name][]=$callback; }
function add_filter(...$args){}
function register_deactivation_hook(...$args){}
function register_activation_hook(...$args){ throw new RuntimeException('Unexpected activation hook'); }
function current_user_can($cap){ return true; }
function farazsms_wallet_add_credit(...$args){ throw new RuntimeException('Unexpected financial write'); }
function farazsms_wallet_balance($id){ return 5000; }
function farazsms_wallet_table(){ return 'wp_farazsms_wallet'; }
function get_woocommerce_currency(){ return 'IRT'; }
class WP_Error {
    public $code;
    function __construct($code,$message,$data){ $this->code=$code; }
}
class ProtectedDB {
    public $prefix='wp_', $last_error='', $queries=array();
    public $wallet=array('user_id'=>11,'amount'=>7000,'used_amount'=>2000,'expires_at'=>'2027-01-03');
    function suppress_errors($b){ return false; }
    function get_results($sql,$format) {
        $this->queries[]=$sql;
        $wallet = array('id','user_id','amount','used_amount','status','description','source','created_at','expires_at');
        $operations = array('operation_key','fingerprint','state','result_json','sms_state','sms_json','created_at','updated_at');
        if ($sql==="SHOW COLUMNS FROM `wp_farazsms_wallet`") $fields=$wallet;
        elseif ($sql==="SHOW COLUMNS FROM `wp_afrand_faraz_wallet_operations`") $fields=$operations;
        elseif ($sql==="SHOW COLUMNS FROM `broken_afrand_faraz_wallet_operations`") $fields=array('operation_key');
        else throw new RuntimeException('Non-inspection query '.$sql);
        return array_map(function($f){ return array('Field'=>$f); },$fields);
    }
    function __call($method,$args) { throw new RuntimeException('Unexpected DB call '.$method); }
}
function check($value,$message){ if (!$value) throw new RuntimeException($message); }
$wpdb = new ProtectedDB();
$original = $wpdb->wallet;
require __DIR__.'/../afrand-faraz-wallet-bridge/afrand-faraz-wallet-bridge.php';
check($wpdb->queries===array() && !isset($hooks['init']), 'Plugin load queried or scheduled database writes');
check(Afrand_Faraz_Wallet_Bridge::permission()===true, 'Existing schema rejected');
check(count($wpdb->queries)===2 && $original===$wpdb->wallet, 'Existing balance or credit changed during check');
$wpdb->prefix='broken_';
$rejected=Afrand_Faraz_Wallet_Bridge::permission();
check($rejected instanceof WP_Error && $rejected->code==='afrand_schema_mismatch', 'Incompatible schema allowed');
check(count($wpdb->queries)===4 && $original===$wpdb->wallet, 'Data changed while rejecting schema');
Afrand_Faraz_Credit_Notifications::run();
check(count($wpdb->queries)===4, 'Cron attempted a query against an incompatible schema');
echo "PASS: zero DB writes/hooks on install and load, read-only preflight, preserved stored credit, REST and cron fail closed with missing columns
";
