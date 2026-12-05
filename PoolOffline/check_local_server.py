import urllib.request
url = "http://localhost:8771/offline-sw.js?v=23"
try:
    with urllib.request.urlopen(url,timeout=5) as response:
        mime = response.headers.get_content_type()
        first = response.read(100).decode("utf-8", "replace")
        print("URL:", url)
        print("HTTP status:", response.status)
        print("Content-Type:", mime)
        print("First characters:", repr(first[:65]))
        if mime in ("text/javascript", "application/javascript") and "Pool Offline" in first:
            print("PASS: Service worker served as JavaScript.")
        else:
            print("FAIL: Wrong response. Another server may be running, or files are missing.")
except Exception as error:
    print("FAILED:",error)
    print("Start 'Start Pool Offline.bat' first and leave its window open.")
