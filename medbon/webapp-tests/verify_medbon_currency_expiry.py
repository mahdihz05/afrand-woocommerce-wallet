import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from werkzeug.serving import make_server

root = Path(__file__).resolve().parents[1] / 'webapp'
sys.path.insert(0, str(root))
from panel.app import create_app
from test_wallet import FakeWallet, workbook

with tempfile.TemporaryDirectory() as folder:
    class ExpiryWallet(FakeWallet):
        def request(self, method, path, **kwargs):
            result = super().request(method, path, **kwargs)
            if path.endswith('/status'):
                result['bridge_version'] = '1.1.9'
            return result
    wallet = ExpiryWallet()
    app = create_app({
        'TESTING': True,
        'WALLET_MODE': True,
        'WC_WRITES_ENABLED': True,
        'DATABASE': str(Path(folder) / 'wallet.sqlite3'),
    }, woo_client=wallet)
    server = make_server('127.0.0.1', 0, app, threaded=True)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            page = browser.new_page(viewport={'width': 390, 'height': 850})
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            expect(page.locator('#connection-state')).to_contain_text('واریز فعال')
            page.locator('#tab-import').click()
            page.locator('#import-expiry').fill('30')
            select = page.locator('#import-currency')
            select.select_option('IRR')
            sheet = workbook([['UI-RIAL', 'مریم', '09121234567', 1500000, None]])
            page.locator('#excel-file').set_input_files({
                'name': 'currency.xlsx', 'buffer': sheet.getvalue(),
                'mimeType': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            })
            page.locator('#preview-file').click()
            expect(page.locator('#preview-summary')).to_contain_text('۱۵۰٬۰۰۰ تومان')
            expect(page.locator('#preview-summary')).to_contain_text('۷٬۵۰۰ تومان')
            select.select_option('IRT')
            expect(page.locator('#import-preview')).to_be_hidden()
            expect(page.locator('#commit-import')).to_be_disabled()
            page.locator('#preview-file').click()
            expect(page.locator('#preview-summary')).to_contain_text('۱٬۵۰۰٬۰۰۰ تومان')
            expect(page.locator('#preview-summary')).to_contain_text('۷۵٬۰۰۰ تومان')
            assert not wallet.transactions
            select.select_option('IRR')
            page.locator('#preview-file').click()
            expect(page.locator('#preview-summary')).to_contain_text('۷٬۵۰۰ تومان')
            page.locator('#commit-import').click()
            expect(page.locator('#confirm-description')).to_contain_text('۷٬۵۰۰ تومان')
            page.locator('#confirm-accept').click()
            expect(page.locator('#import-result')).to_contain_text('واریز تازه: 1')
            assert len(wallet.transactions) == 1
            assert wallet.transactions[0]['amount'] == '7500'
            assert wallet.transactions[0]['currency'] == 'IRT'
            assert wallet.transactions[0]['expiry_days'] == 30
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.locator('#amount-mode').select_option('fixed')
            expect(select).to_be_hidden()
            expect(page.locator('#fixed-amount')).to_be_visible()
            assert not errors, errors
            browser.close()
    finally:
        server.shutdown()
        thread.join()
        server.server_close()
print('PASS: Chrome mobile viewport, each input unit, stale preview invalidation, confirmed conversion and fixed mode')


