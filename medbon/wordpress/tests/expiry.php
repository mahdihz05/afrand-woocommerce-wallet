<?php
require __DIR__.'/php_faraz_wallet_contract.php';
$p['currency']='IRT'; $p['request_id']=str_repeat('e',64); $p['expiry_days']=30;
$fail=false;
$r=Afrand_Faraz_Wallet_Bridge::credit(new Request($p));
check(!is_wp_error($r) && $r['expiry_days']===30 && $calls===4, 'Native expiry not recorded');
$wpdb->saved[$p['request_id']]['fingerprint']=str_repeat('9',64);
$r=Afrand_Faraz_Wallet_Bridge::credit(new Request($p));
check(!is_wp_error($r) && $r['replayed'] && $calls===4, 'Earlier fingerprint issued another credit');
$r=Afrand_Faraz_Wallet_Bridge::credit(new Request(array_merge($p,array('expiry_days'=>31))));
check(is_wp_error($r) && $r->code==='afrand_conflict' && $calls===4, 'Expiry mismatch replayed');
foreach (array(-1, true, array(), 3651, '1.1') as $bad) {
    $r=Afrand_Faraz_Wallet_Bridge::credit(new Request(array_merge($p,array('request_id'=>str_repeat('f',64),'expiry_days'=>$bad))));
    check(is_wp_error($r) && $calls===4,'Invalid expiry accepted');
}
echo "PASS: expiry, invalid expiry, old fingerprints and replay safety
";
