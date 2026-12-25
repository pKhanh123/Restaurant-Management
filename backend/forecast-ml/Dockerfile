FROM python:3.11-slim@sha256:7032841967d07aa3353905945dc186901c89b6b319c61425f4439f677a4a8a34

WORKDIR /opt/forecast
COPY requirements.txt .
RUN python -m pip install --no-cache-dir --requirement requirements.txt
COPY evaluate.py evaluate_synthetic.py publish_synthetic_comparison.py publish_synthetic_workflow.py test_evaluate.py ./
RUN python -m unittest discover -s /opt/forecast -p test_evaluate.py

ENTRYPOINT ["python", "/opt/forecast/evaluate.py"]
