import os
from uvicorn import run

def main() -> None:
    """
    Start the FastAPI app located at `app.py`.
    Binds to 0.0.0.0 so it can be accessed externally (Render, mobile devices, etc.)
    """
    # Automatically use Render's port if deployed, otherwise use 8000 locally
    port = int(os.environ.get("PORT", 8000))
    
    # "app:app" tells it to look for the 'app' instance inside 'app.py' in the current folder
    run("app:app", host="0.0.0.0", port=port, reload=True)

if __name__ == "__main__":
    main()