"""Exercise Doodly's item presentation against a simulated Supabase wallet.

Start npm run dev in a separate terminal, then run this file with Python
Playwright and Chromium installed. The test intercepts every Supabase request.
"""
import copy
import os
import shutil

from playwright.sync_api import expect, sync_playwright


def test_item_rework(browser, width):
    context = browser.new_context(viewport={"width": width, "height": 840})
    page = context.new_page()
    page.set_default_timeout(5000)
    errors, external, calls = [], [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    wallet = {
        "coins": 400,
        "inventory": {"letter": 8, "topic": 1, "old_token": 2},
        "owned": ["skin8", "skin9", "sticker9", "frame_rainbow",
                  "frame_aurora", "frame_crimson_myth", "correct_bloom", "old_badge"],
        "equipped": {"correct": "correct_bloom", "frame": "frame_aurora"},
        "profile": {"name": "QA", "avatar": 8},
    }
    season = {
        "season": "2026-12-01", "ends": "2027-01-01", "level": 0,
        "tiers": [
            {"level": 1, "free": {"coins": 5, "name": "5 xu"},
             "premium": {"item": "sticker9", "name": "Mèo họa sĩ"}},
            {"level": 2, "free": {"item": "correct_bloom", "name": "Hoa nở", "rarity": "epic"},
             "premium": {"item": "frame_crimson_myth", "name": "Hồng Diệm", "rarity": "mythic"}},
        ],
    }
    def api(route):
        request = route.request
        headers = {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "apikey, authorization, content-type",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
        }
        if request.method == "OPTIONS":
            route.fulfill(status=204, headers=headers)
        elif "/auth/v1/token" in request.url:
            route.fulfill(json={"access_token": "test-access", "refresh_token": "test-refresh"},
                          headers=headers)
        else:
            data = request.post_data_json
            action, payload = data["a"], data["payload"]
            calls.append((action, payload))
            if action == "wallet_buy":
                assert payload["item"] == "letter" and payload["tx"]
                wallet["inventory"]["letter"] += 1
                wallet["coins"] -= 20
            if action == "wallet_equip":
                wallet["equipped"][payload["slot"]] = payload["item"]
            result = {"wallet": copy.deepcopy(wallet)}
            if action == "season_status":
                result.update(season)
            route.fulfill(json=result, headers=headers)
    def route_request(route):
        url = route.request.url
        if url.startswith("https://rvwbzoskijbjzibrxucr.supabase.co/"):
            api(route)
        elif url.startswith("http://127.0.0.1:3000/"):
            route.continue_()
        else:
            external.append(url)
            route.abort()
    context.route("**/*", route_request)
    page.goto("http://127.0.0.1:3000/ve.html")
    page.locator("#profileUsername").fill("qa_user")
    page.locator("#profilePassword").fill("test-only-password")
    page.locator("#profileAuthSubmit").click()
    expect(page.locator("#home")).to_be_visible()
    page.locator("#rpgShop").click()
    expect(page.locator('#premiumAvatars img[src*="rework/skin8.png"]')).to_be_visible()
    expect(page.locator('#premiumAvatars img[src*="/avatars/panda.webp"]')).to_be_visible()
    page.locator('[data-shop-tab="item"]').click()
    letter = page.locator("#shopItems .economy-card").filter(has_text="Mở chữ sớm").first
    expect(letter.locator("img")).to_have_attribute("src", "http://127.0.0.1:3000/art/rework/letter.png?v=3.4.1")
    expect(page.get_by_role("button", name="Mua Túi chữ cái 50 xu")).to_be_disabled()
    letter.get_by_role("button", name="Mua Mở chữ sớm 20 xu").click()
    expect(letter.get_by_text("Trong túi: 9/9")).to_be_visible()
    expect(letter.get_by_role("button", name="Mua Mở chữ sớm 20 xu")).to_be_disabled()
    page.locator('[data-shop-tab="effect"]').click()
    effect = page.locator("#shopEffects .economy-card").filter(has=page.get_by_text("Hoa nở", exact=True))
    expect(effect).to_have_attribute("data-rarity", "epic")
    effect.get_by_role("button", name="Tháo hiệu ứng").click()
    effect.get_by_role("button", name="Trang bị").click()
    expect(effect.get_by_role("button", name="Tháo hiệu ứng")).to_be_visible()
    effect.get_by_role("button", name="Xem thử").click()
    expect(page.locator('#effectLayer img.rw-fx-core')).to_have_attribute("src", "http://127.0.0.1:3000/art/rework/correct_bloom.png?v=3.4.1")
    expect(page.locator("#effectLayer .rw-art-particle")).to_have_count(9)
    page.keyboard.press("Escape")
    page.locator("#motionBtn").click()
    page.locator("#rpgShop").click()
    page.locator('[data-shop-tab="effect"]').click()
    effect.get_by_role("button", name="Xem thử").click()
    expect(page.locator("#effectLayer .rw-fx-caption")).to_be_visible()
    expect(page.locator("#effectLayer .rw-art-particle")).to_have_count(0)
    expect(page.locator("#effectLayer")).to_be_hidden()
    page.locator('[data-shop-tab="frame"]').click()
    for frame, filename in [
        ("frame_aurora", "frame_aurora_overlay.png"),
        ("frame_crimson_myth", "rework/frame_crimson_myth.png"),
        ("frame_rainbow", "conic-gradient"),
    ]:
        overlay = page.locator(f'#shopFrames [data-frame="{frame}"] .doodly-frame-overlay')
        assert filename in overlay.evaluate("(node) => getComputedStyle(node).backgroundImage")
    page.keyboard.press("Escape")
    page.locator("#rpgBag").click()
    expect(page.locator("#rpgBagBody").get_by_text("old_token")).to_be_visible()
    expect(page.locator("#rpgBagBody").get_by_text("old_badge")).to_be_visible()
    expect(page.locator('#rpgBagBody img[src*="rework/letter.png"]')).to_be_visible()
    expect(page.locator("#rpgBagBody").get_by_text("× 9")).to_be_visible()
    page.keyboard.press("Escape")
    page.locator("#partyPassBtn").click()
    expect(page.locator('#bpBody img[src*="rework/coins.png"]')).to_be_visible()
    expect(page.locator('#bpBody img[src*="rework/correct_bloom.png"]')).to_be_visible()
    expect(page.locator('#bpBody img[src*="stickers/cat-9.webp"]')).to_be_visible()
    frame_avatar = page.locator("#bpBody [data-frame=frame_crimson_myth] .doodly-frame-avatar").first
    assert "frame_crimson_myth_mask.png" in frame_avatar.evaluate("(node) => getComputedStyle(node).maskImage")

    # Keep the real DOM and item dialog while isolating the shop's room controller.
    page.locator("#bpBack").click()
    page.evaluate("""wallet => {
      document.querySelector('#home').hidden = true;
      document.querySelector('#game').hidden = false;
      const state = {
        code: 'QATEST00', turn: 3, phase: 'drawing', me: 'guesser', drawer: 'artist',
        guessed: [], assist_count: 0, hint_next_at: 106, topic_next_at: 111, wallet
      };
      const shop = window.DoodlyShop.init({
        toast() {}, portrait() { return document.createElement('img'); },
        drawAvatars() {}, getAvatar: () => 8, getState: () => state,
        async act(action, payload) { window.usedItem = { action, payload }; }
      });
      shop.accept(wallet);
      shop.tick(state,100);
      window.testShop = shop;
      shop.trigger({...state, feedback: {id: 1, kind: 'wrong', channel: 'guess'}});
    }""", wallet)
    expect(page.locator('#effectLayer img.rw-fx-core')).to_have_attribute("src", "http://127.0.0.1:3000/art/rework/basic_wrong.png?v=3.4.1")
    page.locator("#itemBtn").evaluate("(button) => button.click()")
    expect(page.locator('#roomItems img[src*="rework/letter.png"]')).to_be_visible()
    use = page.locator("#roomItems .room-item").first.get_by_role("button", name="Dùng")
    expect(use).to_be_enabled()
    expect(page.locator("#roomItems .room-item").last.get_by_role("button", name="Dùng")).to_be_disabled()
    use.click()
    assert page.evaluate("window.usedItem") == {
        "action": "use_item", "payload": {"item": "letter", "turn": 3}
    }
    page.evaluate("window.testShop.exit()")
    expect(page.locator("#effectLayer")).to_be_hidden()
    assert not errors, errors
    assert not external, external
    assert wallet["coins"] == 380
    assert wallet["inventory"]["old_token"] == 2 and "old_badge" in wallet["owned"]
    assert [payload["item"] for action, payload in calls if action == "wallet_equip"] == ["", "correct_bloom"]
    context.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH") or shutil.which("chromium"),
            args=["--no-sandbox"],
        )
        try:
            for width in (1280, 390):
                test_item_rework(browser, width)
        finally:
            browser.close()
    print("Doodly item rework browser checks passed.")
