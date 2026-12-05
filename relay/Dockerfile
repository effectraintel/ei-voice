FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# BUILD 521. EVERY FILE THE APP OPENS AT IMPORT MUST BE NAMED HERE. 520 shipped with
# "COPY app.py voiceprint.py ./" while app.py loaded keyterm_library.json from its own directory, so the
# library was absent from the image, _load_library logged its absence, and /alive published
# live_library: 0 while the model still read scribe_v3_live. A deploy that reports itself landed while a
# component does nothing is the exact fault this estate forbids, so the list is asserted by a test now.
COPY app.py voiceprint.py keyterm_library.json ./
ENV PORT=8080
CMD ["python", "app.py"]
