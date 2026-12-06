<?php
/** WooCommerce administration for the native Faraz wallet. */
defined('ABSPATH') || exit;

final class Afrand_Faraz_Wallet_Admin {
    const SLUG = 'afrand-faraz-wallet-users';
    private const SORT_OPTIONS = array(
        'activity' => 'آخرین تراکنش',
        'balance' => 'بیشترین موجودی',
        'name' => 'نام (الفبایی)',
    );

    static function register() {
        add_submenu_page('farazsms', 'موجودی کیف پول کاربران', 'موجودی کیف پول کاربران', 'manage_woocommerce', self::SLUG, array(__CLASS__, 'render'));
        add_submenu_page('woocommerce', 'موجودی کیف پول فراز', 'موجودی کیف پول فراز', 'manage_woocommerce', self::SLUG, array(__CLASS__, 'render'));
    }

    static function url($args = array()) {
        return add_query_arg(array_merge(array('page' => self::SLUG), $args), admin_url('admin.php'));
    }

    static function money($value) {
        $currency = get_woocommerce_currency();
        $label = array('IRT' => 'تومان', 'IRR' => 'ریال');
        return number_format_i18n((float) $value, floor((float) $value) == (float) $value ? 0 : 2) . ' ' . (isset($label[$currency]) ? $label[$currency] : $currency);
    }

    static function phone($id) {
        foreach (array('afrand_profile_phone', 'billing_phone', 'phone', 'digits_phone_no') as $key) {
            $value = get_user_meta($id, $key, true);
            if ($value !== '') return $value;
        }
        $user = get_userdata($id);
        return $user && preg_match('/^\+?\d{10,13}$/', $user->user_login) ? $user->user_login : '—';
    }

    static function pagination($page, $total, $args) {
        $pages = (int) ceil($total / 20);
        if ($pages <= 1) return;
        echo '<p>' . esc_html(sprintf('صفحه %s از %s', $page, $pages)) . ' ';
        if ($page > 1) echo '<a class="button" href="' . esc_url(self::url(array_merge($args, array('paged' => $page - 1)))) . '">قبلی</a> ';
        if ($page < $pages) echo '<a class="button" href="' . esc_url(self::url(array_merge($args, array('paged' => $page + 1)))) . '">بعدی</a>';
        echo '</p>';
    }

    static function render() {
        if (!current_user_can('manage_woocommerce')) wp_die('دسترسی مجاز نیست.', '', array('response' => 403));
        echo '<div class="wrap"><h1>موجودی کیف پول کاربران فراز</h1>';
        if (!function_exists('farazsms_wallet_balance') || !function_exists('farazsms_wallet_table') || !function_exists('get_woocommerce_currency')) {
            echo '<div class="notice notice-error"><p>افزونه فراز و ووکامرس باید فعال باشند.</p></div></div>';
            return;
        }
        if (class_exists('Afrand_Faraz_Wallet_Bridge') && !Afrand_Faraz_Wallet_Bridge::schema_ready()) {
            echo '<div class="notice notice-error"><p>ساختار جدول‌های موجود کیف پول یا واسط قابل تأیید نیست.</p></div></div>';
            return;
        }
        echo '<p>این صفحه موجودی واقعی کیف پول فراز را نشان می‌دهد. واریز مستقیم و مبالغ کش‌بک محاسبه‌شده در برنامه، همگی در همین کیف پول ثبت می‌شوند. بخش کش‌بک خود فراز، دفتر جداگانه‌ای دارد.</p>';
        $id = isset($_GET['user_id']) ? absint($_GET['user_id']) : 0;
        $page = isset($_GET['paged']) ? max(1, min(100000, absint($_GET['paged']))) : 1;
        if ($id) self::history($id, $page);
        else self::users($page);
        echo '</div>';
    }

    static function users($page) {
        global $wpdb;
        $search = isset($_GET['s']) && is_scalar($_GET['s']) ? sanitize_text_field(wp_unslash($_GET['s'])) : '';
        $search = function_exists('mb_substr') ? mb_substr($search, 0, 100) : substr($search, 0, 100);
        $search = strtr($search, array('۰'=>'0','۱'=>'1','۲'=>'2','۳'=>'3','۴'=>'4','۵'=>'5','۶'=>'6','۷'=>'7','۸'=>'8','۹'=>'9','٠'=>'0','١'=>'1','٢'=>'2','٣'=>'3','٤'=>'4','٥'=>'5','٦'=>'6','٧'=>'7','٨'=>'8','٩'=>'9'));
        $sort = isset($_GET['sort']) && is_string($_GET['sort']) ? wp_unslash($_GET['sort']) : '';
        $sort = isset(self::SORT_OPTIONS[$sort]) ? $sort : 'balance';
        echo '<form method="get"><input type="hidden" name="page" value="' . esc_attr(self::SLUG) . '"><label for="wallet-search">نام، موبایل یا شناسه کاربر </label><input id="wallet-search" name="s" value="' . esc_attr($search) . '"> ';
        echo '<label for="wallet-sort">مرتب‌سازی </label><select id="wallet-sort" name="sort">';
        foreach (self::SORT_OPTIONS as $key => $label) {
            echo '<option value="' . esc_attr($key) . '"' . ($sort === $key ? ' selected' : '') . '>' . esc_html($label) . '</option>';
        }
        echo '</select> <button class="button">اعمال</button></form>';
        $where = '1=1';
        if ($search !== '') {
            $like = '%' . $wpdb->esc_like($search) . '%';
            $where = $wpdb->prepare("(u.display_name LIKE %s OR u.user_login LIKE %s OR CAST(u.ID AS CHAR) = %s OR EXISTS (SELECT 1 FROM {$wpdb->usermeta} m WHERE m.user_id=u.ID AND m.meta_key IN ('afrand_profile_phone','billing_phone','phone','digits_phone_no') AND m.meta_value LIKE %s))", $like, $like, $search, $like);
        }
        $total = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->users} u WHERE $where");
        if ($wpdb->last_error) { echo '<p>خواندن کاربران با خطا روبه‌رو شد.</p>'; return; }
        $page = min($page, max(1, (int) ceil($total / 20)));
        $join = '';
        $order = 'u.display_name ASC, u.ID DESC';
        if ($sort !== 'name') {
            $table = farazsms_wallet_table();
            if ($sort === 'activity') {
                $metric = "SELECT user_id, MAX(created_at) AS sort_value FROM $table GROUP BY user_id";
                $order = 'wallet_metric.sort_value DESC, u.ID DESC';
            } else {
                $metric = $wpdb->prepare("SELECT user_id, SUM(GREATEST(0, amount - used_amount)) AS sort_value FROM $table
                    WHERE status = 'active' AND (expires_at IS NULL OR expires_at > %s) GROUP BY user_id", current_time('mysql'));
                $order = 'COALESCE(wallet_metric.sort_value, 0) DESC, u.ID DESC';
            }
            $join = "LEFT JOIN ($metric) wallet_metric ON wallet_metric.user_id = u.ID";
        }
        $limit = $wpdb->prepare('LIMIT %d OFFSET %d', 20, ($page - 1) * 20);
        $users = $wpdb->get_results("SELECT u.ID,u.display_name FROM {$wpdb->users} u $join WHERE $where ORDER BY $order $limit");
        if ($wpdb->last_error) { echo '<p>خواندن کاربران با خطا روبه‌رو شد؛ دوباره تلاش کنید.</p>'; return; }
        update_meta_cache('user', wp_list_pluck($users, 'ID'));
        echo '<p>همه کاربران، شامل کاربران با موجودی صفر — ' . esc_html(self::SORT_OPTIONS[$sort]) . ' — تعداد نتیجه: ' . esc_html($total) . '</p><div style="overflow:auto"><table class="widefat striped"><thead><tr><th>شناسه</th><th>نام</th><th>موبایل</th><th>موجودی قابل استفاده</th><th>جزئیات</th></tr></thead><tbody>';
        foreach ($users as $user) {
            $balance = farazsms_wallet_balance($user->ID);
            $balance_error = (bool) $wpdb->last_error;
            echo '<tr><td>' . esc_html($user->ID) . '</td><td>' . esc_html($user->display_name) . '</td><td dir="ltr">' . esc_html(self::phone($user->ID)) . '</td><td>' . esc_html($balance_error ? 'خطا در دریافت موجودی' : self::money($balance)) . '</td><td><a href="' . esc_url(self::url(array('user_id' => $user->ID, 'sort' => $sort, 's' => $search, 'list_page' => $page))) . '">سوابق کیف پول</a></td></tr>';
        }
        if (!$users) echo '<tr><td colspan="5">کاربری پیدا نشد.</td></tr>';
        echo '</tbody></table></div>';
        self::pagination($page, $total, array('s' => $search, 'sort' => $sort));
    }

    private const REMOVED_MARKER = '/\s*\[AFRAND-REMOVED:([0-9]+(?:\.[0-9]+)?)\]$/';

    private static function clean_description($description) {
        $description = preg_replace(self::REMOVED_MARKER, '', (string) $description);
        return preg_replace('/\s*\[AFRAND:[a-f0-9]{64}\]/i', '', $description);
    }

    private static function has_unused_credit($row) {
        return $row->status === 'active' && (float) $row->amount > (float) $row->used_amount && (float) $row->used_amount >= 0;
    }

    private static function removal_nonce($id, $row) {
        return 'afrand_faraz_remove_' . $id . '_' . $row->id . '_' . hash('sha256', wp_json_encode(array($row->amount, $row->used_amount, $row->expires_at, $row->description)));
    }

    static function remove_credit() {
        if (!current_user_can('manage_woocommerce')) {
            wp_die('دسترسی مجاز نیست.', '', array('response' => 403));
        }
        $id = isset($_POST['user_id']) && is_string($_POST['user_id']) ? absint($_POST['user_id']) : 0;
        $credit_id = isset($_POST['credit_id']) && is_string($_POST['credit_id']) ? absint($_POST['credit_id']) : 0;
        $nonce = isset($_POST['afrand_remove_nonce']) && is_string($_POST['afrand_remove_nonce']) ? wp_unslash($_POST['afrand_remove_nonce']) : '';
        $status = 'retry';
        $lock = 'faraz-wallet-' . $id;
        if ($nonce && $id && $credit_id && Afrand_Faraz_Wallet_Bridge::schema_ready() && Afrand_Faraz_Wallet_Bridge::lock($lock)) {
            try {
                if (self::remove_unused_amount($id, $credit_id, $nonce)) $status = 'yes';
            } finally {
                Afrand_Faraz_Wallet_Bridge::unlock($lock);
            }
        }
        wp_safe_redirect(self::url(array('user_id' => $id, 'removed' => $status)));
        exit;
    }

    private static function remove_unused_amount($id, $credit_id, $nonce) {
        global $wpdb;
        $table = farazsms_wallet_table();
        $row = $wpdb->get_row($wpdb->prepare("SELECT id,amount,used_amount,status,expires_at,description FROM $table WHERE id=%d AND user_id=%d", $credit_id, $id));
        if (!$row || !self::has_unused_credit($row) || !wp_verify_nonce($nonce, self::removal_nonce($id, $row))) return false;
        $description = (string) $row->description;
        if (preg_match('/\[AFRAND:([a-f0-9]{64})\]/', $description, $match)) {
            $operation = Afrand_Faraz_Wallet_Bridge::saved($match[1]);
            if (!$operation || $operation['state'] !== 'succeeded') return false;
        }
        $audited = preg_match(self::REMOVED_MARKER, $description) ? $description : rtrim($description) . ' [AFRAND-REMOVED:' . $row->amount . ']';
        // wpdb::query does not validate field lengths as wpdb::update does.
        // Check the native column before appending the audit marker.
        $column = $wpdb->get_row("SHOW COLUMNS FROM $table WHERE Field = 'description'");
        if (!$column || !is_string($column->Type)) return false;
        $type = strtolower($column->Type);
        $text_limits = array('tinytext' => 255, 'text' => 65535, 'mediumtext' => 16777215, 'longtext' => 4294967295);
        if (preg_match('/^(?:var)?char\(([0-9]+)\)$/D', $type, $match)) {
            $count = preg_match_all('/./us', $audited);
            if ($count === false || $count > (int) $match[1]) return false;
        } elseif (!isset($text_limits[$type]) || strlen($audited) > $text_limits[$type]) {
            return false;
        }
        // Keep the row and its consumed amount so a later WooCommerce refund can still restore that amount.
        $updated = $wpdb->query($wpdb->prepare("UPDATE $table SET amount=used_amount, description=%s
            WHERE id=%d AND user_id=%d AND status='active' AND (expires_at IS NULL OR expires_at>%s)
                AND amount=%s AND used_amount=%s AND BINARY COALESCE(description,'')=BINARY %s",
            $audited, $credit_id, $id, current_time('mysql'), $row->amount, $row->used_amount, $description));
        if ($updated !== 1) return false;
        clean_user_cache($id);
        return true;
    }

    static function history($id, $page) {
        global $wpdb;
        $user = get_userdata($id);
        $return = array();
        if (isset($_GET['sort']) && is_string($_GET['sort']) && isset(self::SORT_OPTIONS[$_GET['sort']])) $return['sort'] = $_GET['sort'];
        if (isset($_GET['s']) && is_string($_GET['s'])) $return['s'] = sanitize_text_field(wp_unslash($_GET['s']));
        if (isset($_GET['list_page']) && is_scalar($_GET['list_page'])) $return['paged'] = max(1, absint($_GET['list_page']));
        echo '<p><a href="' . esc_url(self::url($return)) . '">بازگشت به فهرست کاربران</a></p>';
        if (!$user) { echo '<p>کاربر پیدا نشد.</p>'; return; }
        $removed = isset($_GET['removed']) && is_string($_GET['removed']) ? $_GET['removed'] : '';
        if ($removed === 'yes') echo '<div class="notice notice-success"><p>ماندهٔ استفاده‌نشدهٔ واریز حذف شد.</p></div>';
        if ($removed === 'retry') echo '<div class="notice notice-warning"><p>مانده حذف نشد. وضعیت تازهٔ واریز را بررسی کنید.</p></div>';
        $balance = farazsms_wallet_balance($id);
        if ($wpdb->last_error) { echo '<p>دریافت موجودی با خطا روبه‌رو شد.</p>'; return; }
        echo '<h2>' . esc_html($user->display_name . ' — ' . self::phone($id)) . '</h2><p>موجودی قابل استفاده: <strong>' . esc_html(self::money($balance)) . '</strong></p>';
        $table = farazsms_wallet_table();
        $total = (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM $table WHERE user_id=%d", $id));
        if ($wpdb->last_error) { echo '<p>خواندن سوابق با خطا روبه‌رو شد.</p>'; return; }
        $page = min($page, max(1, (int) ceil($total / 20)));
        $rows = $wpdb->get_results($wpdb->prepare("SELECT id,amount,used_amount,status,description,source,created_at,expires_at FROM $table WHERE user_id=%d ORDER BY id DESC LIMIT %d OFFSET %d", $id, 20, ($page - 1) * 20));
        if ($wpdb->last_error) { echo '<p>خواندن سوابق با خطا روبه‌رو شد.</p>'; return; }
        $sms=array();
        if (class_exists('Afrand_Faraz_Credit_Notifications')) {
            $keys=array();
            foreach ($rows as $row) if (preg_match('/\[AFRAND:([a-f0-9]{64})\]/',(string)$row->description,$match)) $keys[]=$match[1];
            if ($keys) {
                $placeholders=implode(',',array_fill(0,count($keys),'%s'));
                $notifications=$wpdb->get_results($wpdb->prepare('SELECT operation_key,sms_state FROM '.Afrand_Faraz_Wallet_Bridge::table()." WHERE operation_key IN ($placeholders)",$keys));
                foreach ((array)$notifications as $notification) $sms[$notification->operation_key]=$notification->sms_state;
            }
        }
        echo '<p>مبلغ مصرف‌شده، مصرف از هر اعتبار را نشان می‌دهد. اعتبار منقضی یا غیرفعال در موجودی قابل استفاده محاسبه نمی‌شود. وضعیت پیامک فقط برای شارژهای جدید برنامه است؛ پذیرش سامانه به معنی تأیید تحویل به گوشی نیست.</p><div style="overflow:auto"><table class="widefat striped"><thead><tr><th>شناسه</th><th>تاریخ واریز</th><th>مبلغ واریز</th><th>مصرف‌شده</th><th>وضعیت</th><th>انقضا</th><th>توضیحات</th><th>پیامک شارژ</th><th>عملیات</th></tr></thead><tbody>';
        foreach ($rows as $row) {
            $expired = $row->expires_at && $row->expires_at <= current_time('mysql');
            $status = $row->status === 'active' ? ($expired ? 'منقضی' : 'فعال') : $row->status;
            $recorded = (string) $row->description;
            $description = self::clean_description($recorded);
            $removed_before = preg_match(self::REMOVED_MARKER, $recorded, $original);
            $display_amount = $removed_before ? $original[1] : $row->amount;
            if ($removed_before) $description .= ' — ماندهٔ آزاد این واریز تعدیل شده است.';
            $sms_label='—';
            if (preg_match('/\[AFRAND:([a-f0-9]{64})\]/',(string)$row->description,$match) && isset($sms[$match[1]])) {
                $labels=Afrand_Faraz_Credit_Notifications::labels();
                $sms_label=isset($labels[$sms[$match[1]]]) ? $labels[$sms[$match[1]]] : 'نیازمند بررسی';
            }
            echo '<tr>';
            foreach (array($row->id, $row->created_at, self::money($display_amount), self::money($row->used_amount), $status, $row->expires_at ?: 'بدون انقضا', $description, $sms_label) as $value) echo '<td>' . esc_html($value) . '</td>';
            echo '<td>';
            if (!$expired && self::has_unused_credit($row)) {
                echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '">';
                echo '<input type="hidden" name="action" value="afrand_faraz_remove_credit">';
                echo '<input type="hidden" name="user_id" value="' . esc_attr($id) . '"><input type="hidden" name="credit_id" value="' . esc_attr($row->id) . '">';
                wp_nonce_field(self::removal_nonce($id, $row), 'afrand_remove_nonce', false);
                echo '<button class="button button-small" onclick="return confirm(&quot;ماندهٔ استفاده‌نشدهٔ این واریز حذف شود؟&quot;)">حذف واریز</button></form>';
            } else {
                echo '—';
            }
            echo '</td></tr>';
        }
        if (!$rows) echo '<tr><td colspan="9">واریزی ثبت نشده است.</td></tr>';
        echo '</tbody></table></div>';
        if (isset($return['paged'])) { $return['list_page'] = $return['paged']; unset($return['paged']); }
        self::pagination($page, $total, array('user_id' => $id) + $return);
    }
}
