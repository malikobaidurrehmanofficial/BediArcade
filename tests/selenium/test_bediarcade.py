"""
BediArcade — Real Selenium Browser Automation Suite
Supports:
  BASE_URL            (default: http://127.0.0.1:18080)
  SELENIUM_REMOTE_URL (optional: e.g. http://selenium-chrome:4444/wd/hub)

Note: Verifies DOM presence of music/SFX controls, NOT acoustic audio output.
Run with:
  pytest tests/selenium/test_bediarcade.py --junitxml=reports/selenium-junit.xml
"""

import os
import time
from pathlib import Path
import pytest
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

BASE_URL = os.environ.get("BASE_URL", "http://127.0.0.1:18080").rstrip("/")
REMOTE_URL = os.environ.get("SELENIUM_REMOTE_URL", "").strip()
SCREENSHOT_DIR = Path(os.environ.get("SCREENSHOT_DIR", "reports/screenshots"))

GAMES = [
    ("campus-escape", "/games/campus-escape/", "playBtn"),
    ("neon-snake", "/games/neon-snake/", "playBtn"),
    ("flappy-dash", "/games/flappy-dash/", "playBtn"),
    ("space-shooter", "/games/space-shooter/", "playBtn"),
    ("brick-breaker", "/games/brick-breaker/", "playBtn"),
    ("skystack", "/skystack/", "playBtn"),
]


@pytest.fixture
def driver(request):
    opts = Options()
    opts.add_argument("--headless=new")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument("--window-size=1280,800")

    if REMOTE_URL:
        drv = webdriver.Remote(command_executor=REMOTE_URL, options=opts)
    else:
        drv = webdriver.Chrome(options=opts)

    drv.set_page_load_timeout(20)
    yield drv

    # Save screenshot automatically on failure
    rep = getattr(request.node, "rep_call", None)
    if rep and rep.failed:
        SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
        safe = request.node.name.replace("[", "_").replace("]", "_")
        drv.save_screenshot(str(SCREENSHOT_DIR / f"{safe}.png"))
    drv.quit()


@pytest.hookimpl(tryfirst=True, hookwrapper=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    rep = outcome.get_result()
    setattr(item, f"rep_{rep.when}", rep)


def test_homepage_cards_controls_and_status(driver):
    wait = WebDriverWait(driver, 12)
    driver.get(f"{BASE_URL}/")

    assert "BediArcade" in driver.title
    logo = wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, ".brand-logo")))
    assert logo is not None

    # All 6 game cards visible
    cards = wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".game-card"))
    assert len(cards) == 6, f"Expected 6 game cards, got {len(cards)}"

    # Audio controls exist (DOM check only — acoustic playback requires human check)
    assert driver.find_element(By.ID, "musicToggle").is_displayed()
    assert driver.find_element(By.ID, "soundToggle").is_displayed()

    # Leaderboard & Service Status sections render
    assert driver.find_element(By.ID, "leaderboard").is_displayed()
    status_cards = wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".service-card"))
    assert len(status_cards) == 7, f"Expected 7 service cards (6 games + leaderboard), got {len(status_cards)}"


@pytest.mark.parametrize("game_id,route,start_btn_id", GAMES)
def test_game_launches_renders_canvas_and_interacts(driver, game_id, route, start_btn_id):
    wait = WebDriverWait(driver, 12)
    driver.get(f"{BASE_URL}{route}")

    canvas = wait.until(EC.visibility_of_element_located((By.ID, "gameCanvas")))
    assert canvas.size["width"] > 100 and canvas.size["height"] > 100

    # Audio mixer buttons mounted inside game topbar
    music_btn = wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, '[data-ba="music"]')))
    sfx_btn = driver.find_element(By.CSS_SELECTOR, '[data-ba="sfx"]')
    assert music_btn is not None and sfx_btn is not None

    # Click start button and send a gameplay key interaction
    start_btn = wait.until(EC.element_to_be_clickable((By.ID, start_btn_id)))
    start_btn.click()
    time.sleep(0.4)

    body = driver.find_element(By.TAG_NAME, "body")
    body.send_keys(Keys.SPACE)
    body.send_keys(Keys.ARROW_RIGHT)
    time.sleep(0.3)

    # Back to portal link navigates home cleanly
    back = driver.find_element(By.CSS_SELECTOR, ".back-btn")
    back.click()
    wait.until(EC.presence_of_element_located((By.ID, "gamesGrid")))
    assert "BediArcade" in driver.title
