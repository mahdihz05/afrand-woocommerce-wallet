<?php
define('ABSPATH', __DIR__);
function add_action(...$a){}
function add_filter(...$a){}
function register_deactivation_hook(...$a){}
function is_wp_error($v){ return $v instanceof WP_Error; }
function sanitize_text_field($v){ return $v; }
function current_user_can($cap){ return true; }
function get_user_meta($id,$key,$single){ $GLOBALS['meta_reads']++; return $GLOBALS['records'][$id][$key] ?? ''; }
function get_userdata($id){ return $GLOBALS['users'][$id] ?? false; }
function check($condition,$message){ if (!$condition) throw new RuntimeException($message); }
class WP_Error {
    function __construct(public $code, public $message, public $data) {}
}
class Req {
    function __construct(private $values) {}
    function get_param($key){ return $this->values[$key] ?? null; }
}
class ReadDB {
    public $usermeta='wp_usermeta', $users='wp_users', $last_error='', $queries=0, $fail=false;
    function __construct(public $db) {}
    function prepare($sql,...$args){ return array($sql,is_array($args[0]) ? $args[0] : $args); }
    function run($q) {
        $this->queries++;
        check(str_starts_with($q[0],'SELECT'), 'Non-read query');
        if ($this->fail) { $this->last_error='Read failure'; return null; }
        $this->last_error='';
        $statement=$this->db->prepare(preg_replace('/%[ds]/','?',$q[0]));
        $statement->execute($q[1]);
        return $statement;
    }
    function get_results($q){ $s=$this->run($q); return $s ? $s->fetchAll(PDO::FETCH_OBJ) : null; }
    function get_col($q){ $s=$this->run($q); return $s ? $s->fetchAll(PDO::FETCH_COLUMN) : array(); }
}
$db=new PDO('sqlite::memory:');
$db->exec('CREATE TABLE wp_usermeta(umeta_id INTEGER PRIMARY KEY, user_id INTEGER, meta_key TEXT, meta_value TEXT)');
$db->exec('CREATE TABLE wp_users(ID INTEGER PRIMARY KEY, user_login TEXT)');
$db->exec('CREATE INDEX user_login ON wp_users(user_login)');
$insert=$db->prepare('INSERT INTO wp_usermeta(user_id,meta_key,meta_value) VALUES(?,?,?)');
$db->beginTransaction();
for($i=1;$i<=35734;$i++){
    for($j=0;$j<12;$j++) $insert->execute(array($i,'billing_test_'.$j,'test'));
    $insert->execute(array($i,'billing_phone','0912'.str_pad((string)$i,7,'0',STR_PAD_LEFT)));
}
$records=array(41=>array('billing_phone'=>' +۹۸ (۹۹۳) ۱۲۳-۴۵۶۷ '),
    35734=>array('digits_phone_no'=>'٠٩٩٣١٢٣٤٥٦٧'),
    3=>array('afrand_profile_phone'=>'09931112233','billing_phone'=>'09931234567'));
$users=array();
foreach($records as $id=>$meta) foreach($meta as $key=>$value) $insert->execute(array($id,$key,$value));
foreach(array(41=>'u41',35734=>'u35734',3=>'u3',4=>'00989931234567') as $id=>$login){
    $users[$id]=(object)array('ID'=>$id,'display_name'=>'Test '.$id,'user_login'=>$login);
    $db->prepare('INSERT INTO wp_users VALUES (?,?)')->execute(array($id,$login));
}
$db->commit();
$wpdb=new ReadDB($db);
$meta_reads=0;
require __DIR__.'/../afrand-faraz-wallet-bridge/afrand-faraz-wallet-bridge.php';
$started=microtime(true);
$r=Afrand_Faraz_Wallet_Bridge::search(new Req(array('q'=>'09931234567')));
$ids=array_column($r['customers'],'id');
sort($ids);
check($ids===array(4,41,35734),'Lost a match or selected an outdated secondary phone');
check($wpdb->queries<=11 && $meta_reads<40,'Search loaded unrelated customer metadata');
printf("PASS: 35,734 customers, 464k metadata rows, %d read queries, %d user metadata reads, %.3f seconds locally
",$wpdb->queries,$meta_reads,microtime(true)-$started);
$phones=array('09931234567','09931112233');
for($i=0;$i<498;$i++) $phones[]='0994'.str_pad((string)$i,7,'0',STR_PAD_LEFT);
$r=Afrand_Faraz_Wallet_Bridge::lookup_customers(new Req(array('phones'=>$phones)));
check(count($r['matches'])===500 && count($r['matches']['09931234567'])===3 && $r['matches']['09931112233'][0]['id']===3 && $r['matches']['09940000000']===array(),'Incorrect bulk results');
$wpdb->fail=true;
$r=Afrand_Faraz_Wallet_Bridge::search(new Req(array('q'=>'09931234567')));
check(is_wp_error($r) && $r->code==='afrand_phone_search_failed','Search failure presented as no results');
echo "PASS: bulk matching, historical phone formats, priority, duplicates, and explicit read errors
";
