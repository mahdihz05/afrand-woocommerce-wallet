# آزمون و بازسازی بسته‌ها

از پوشهٔ `medbon` تگ انتشار اجرا کنید. آزمون‌ها از حساب و دادهٔ ساختگی استفاده می‌کنند.

```bash
python -m pip install -r webapp/requirements.txt
cd webapp
python -m unittest discover -s ../webapp-tests -q
cd ..
for test in wordpress/tests/*.php; do php "$test" || exit; done
python package_release.py ./dist
```

اجرای آزمون‌های PHP به PHP 8.0+ با `mbstring` و `pdo_sqlite` نیاز دارد. حداقل PHP برای خود افزونه 7.4 است. دو آزمون مرورگر اختیاری‌اند و پیش‌نمایش، تبدیل ریال، واریز و انقضا را با بک‌اند ساختگی بررسی می‌کنند.

```bash
python -m pip install playwright
python -m playwright install chromium
python webapp-tests/verify_medbon_currency_ui.py
python webapp-tests/verify_medbon_currency_expiry.py
```

خروجی انتشار دو ZIP قبلاً تحویل‌شده را با همان بایت‌ها نگه می‌دارد. بسته‌بندی دوباره همان فایل‌های منبع را با فرادادهٔ ثابت ZIP می‌سازد. برای هر سری فایل، از `SHA256SUMS.txt` همراه همان سری برای بررسی استفاده کنید.

پیش از فعال‌سازی روی سایت دیگر، با مقصد مشخص و نوشتن خاموش، ورود، وضعیت اتصال، جست‌وجو، هر سه مرتب‌سازی و نمایش سوابق را بررسی کنید. سپس در محیط آزمایشی یا با حساب ویژهٔ تست، کنترل موجودی، پیامک، تلاش مجدد همان عملیات و انقضای یک واریز را انجام دهید.
