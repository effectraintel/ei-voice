"""The entrypoint the buildpack could not find.

The console build failed with "for Python, provide a main.py or app.py file or set an entrypoint with
GOOGLE_ENTRYPOINT", although app.py sits in the same directory as this file. Rather than argue with the builder,
this file removes the argument: it does nothing but call the relay's own main().

It is inert when the Dockerfile is used instead, because the Dockerfile copies only app.py, voiceprint.py and
requirements.txt into the image.
"""
from app import main

if __name__ == "__main__":
    main()
