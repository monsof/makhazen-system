import asyncio
from playwright.async_api import async_playwright
B="http://127.0.0.1:48001"
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await br.new_context(viewport={"width":1440,"height":900})
        pg=await ctx.new_page()
        await pg.goto(B); await pg.wait_for_timeout(800)
        await pg.fill("[name=username]","admin"); await pg.fill("[name=password]","1234"); await pg.click("button[type=submit]"); await pg.wait_for_timeout(1500)
        async def grab(js, name):
            await pg.evaluate("document.querySelectorAll('iframe').forEach(f=>f.remove())")
            await pg.evaluate(js); await pg.wait_for_timeout(600)
            html=await pg.evaluate("document.querySelector('iframe') && document.querySelector('iframe').contentDocument.documentElement.outerHTML")
            p2=await ctx.new_page()
            await p2.route(B+"/__print", lambda r: r.fulfill(body=html, content_type="text/html; charset=utf-8"))
            await p2.goto(B+"/__print"); await p2.wait_for_timeout(800)
            await p2.pdf(path=f"/home/claude/tests/shots/{name}.pdf", prefer_css_page_size=True, print_background=True)
            await p2.close()
        await grab("GET('/api/vouchers/IN-000001').then(printVoucher)", "print_voucher")
        await pg.goto(B+"/#/reports/stock"); await pg.wait_for_timeout(1500)
        await grab("document.querySelector('#prn').click()", "print_stock")
        await br.close()
asyncio.run(main())
