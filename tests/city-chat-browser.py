"""Run with tests/city-preview.mjs and Python Playwright Chromium."""
import asyncio,time
from playwright.async_api import async_playwright

url='http://127.0.0.1:3308/ty-phu.html'
async def wait(p,expr,t=12):
 end=time.monotonic()+t
 while time.monotonic()<end:
    if await p.evaluate(expr):return
    await asyncio.sleep(.14)
 raise Exception(expr+' '+str(await p.evaluate("[document.getElementById('network').innerText,document.getElementById('joinError').innerText,document.getElementById('chatInfo').innerText]")))
async def chat(a,b,msg):
 await a.locator('#chatText').fill(msg)
 await a.locator('#chatText').press('Enter')
 for p in [a,b] if b else [a]:
    await wait(p,f"document.querySelector('#chatList').textContent.includes('{msg}')",7)
async def visible(p):
 return await p.evaluate("""()=>{let l=document.querySelector('#chatList'),r=l.getBoundingClientRect(),e=l.lastElementChild,b=e.getBoundingClientRect(),x=b.left+10,y=b.bottom-7;return [l.clientHeight,Math.round(r.bottom-b.bottom),y>=r.top&&y<=r.bottom&&l.contains(document.elementFromPoint(x,y)),l.scrollHeight-l.clientHeight-l.scrollTop]}""")
async def main():
 async with async_playwright() as pw:
    b=await pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
    p=await b.new_page(viewport={'width':1280,'height':850});q=await b.new_page(viewport={'width':390,'height':844})
    for a,n in [(p,'DQA84chatA'),(q,'DQA84chatB')]:
        a.on('pageerror',lambda e:print('error',e))
        await a.goto(url,wait_until='domcontentloaded');await a.click('#netMode');await a.fill('#nickname',n)
    try:
        await p.click('#begin');await p.wait_for_selector('#code');await q.fill('#joinCode',await p.inner_text('#code'));await q.press('#joinCode','Enter')
        for a in [p,q]:await wait(a,'game?.players.length===2 && !busy')
        for k in range(6):
            a,c=(p,q) if k%2==0 else (q,p)
            await chat(a,c,'Chờ bạn vào phòng nhé '+str(k))
            await asyncio.sleep(.55)
        await p.click('#start')
        for a in [p,q]:await wait(a,"game?.phase==='roll'&&!busy")
        assert (await visible(q))[2]
        await chat(p,q,'Bắt đầu nhé!')
        assert (await visible(q))[2]

        await chat(q,p,'Ok')
        await q.fill('#chatText','Tiếp nè');await q.press('#chatText','Enter');await asyncio.sleep(1.5)
        await wait(p,"document.querySelector('#chatList').textContent.includes('Tiếp nè')")
        for w,h in [(375,667),(360,640),(844,390),(915,412),(1280,720)]:
            await q.set_viewport_size({'width':w,'height':h});await asyncio.sleep(.25)
            await q.evaluate("()=>{$('chatList').scrollTop=9999}")
            assert (await visible(q))[2],(w,h)

        await q.set_viewport_size({'width':390,'height':844});await asyncio.sleep(.4)
        await q.evaluate("()=>{$('chatList').scrollTop=0}");await asyncio.sleep(.3)
        await chat(p,q,'Đang đọc tin cũ')
        assert await q.is_visible('#chatLatest')
        await q.click('#chatLatest')
        assert (await visible(q))[2]
        await q.reload(wait_until='domcontentloaded');await wait(q,"game?.phase==='roll'&&!busy")
        assert (await visible(q))[2]
    finally:
        for a in [p,q]:
            await wait(a,'!busy')
            await a.evaluate("async()=>{if(onlineRoom)await sendAction('leave')}")
    await p.close();await q.close()
    p=await b.new_page(viewport={'width':390,'height':844})
    await p.goto(url,wait_until='domcontentloaded')
    for k in range(2):
        await p.click('#netMode');await p.fill('#nickname','DQA84switch');await p.click('#begin')
        await wait(p,'!!onlineRoom && !busy')
        if not k:
            await chat(p,None,'Tin A1');await asyncio.sleep(1.25);await chat(p,None,'Tin A2')
        else:
            assert 'Tin A' not in await p.inner_text('#chatList')
            await p.fill('#chatText','Tin B');await p.press('#chatText','Enter');await asyncio.sleep(1)
            await wait(p,"document.querySelector('#chatList').textContent.includes('Tin B')")
        await p.click('#leave');await wait(p,'!onlineRoom && !busy')

    await p.click('#localMode')
    await p.click('#begin')
    await p.click('#back')
    await p.wait_for_selector('#setup')
    await b.close()
    print('Chat overflow, room change, rapid send, viewport, reconnect and local return passed')
asyncio.run(main())
