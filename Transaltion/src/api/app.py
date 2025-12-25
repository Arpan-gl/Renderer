"""FastAPI application that exposes translation endpoints."""

from __future__ import annotations

import filecmp
import io
import json
import logging
import os
import shutil
import sys
import threading
import time
import uuid
import wave
from pathlib import Path
from types import SimpleNamespace
from typing import Dict, Optional, Tuple, Union

from docx import Document
from dotenv import load_dotenv
from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from src.main import PageSelectionError, execute_translation, parse_page_selection
from src.gemini_client import TranslationClientError
from src.pdf_parser import PDFParseError
from src.legacy import (
	SummaryClient,
	convert_pdf_to_docx_pdf2docx,
	translate_docx_advanced,
	translation_cache,
)
from src.legacy.gemini_setup import log_gemini_usage

load_dotenv()

ROOT_DIR = Path(__file__).resolve().parents[2]
UPLOAD_FOLDER = ROOT_DIR / "uploads"
UPLOAD_FOLDER.mkdir(exist_ok=True)
WEB_DIR = ROOT_DIR / "web"

logger = logging.getLogger("translation_api")
logging.basicConfig(level=logging.INFO)

app = FastAPI(title="Translation Service API")
app.add_middleware(
	CORSMiddleware,
	allow_origins=["*"],
	allow_credentials=True,
	allow_methods=["*"],
	allow_headers=["*"],
)

if WEB_DIR.exists():
	app.mount("/web", StaticFiles(directory=WEB_DIR, html=True), name="frontend")

MAX_UPLOAD_BYTES = 16 * 1024 * 1024
TEMP_PDF_DOWNLOADS: Dict[str, Tuple[bytes, str, float]] = {}


def _bool_from_form(value: Optional[str] | bool, default: bool = False) -> bool:
	if isinstance(value, bool):
		return value
	if value is None:
		return default
	return value.strip().lower() in {"1", "true", "yes", "on"}


def _int_from_form(
	value: Optional[str | int],
	default: int,
	*,
	min_value: Optional[int] = None,
	max_value: Optional[int] = None,
) -> int:
	try:
		if isinstance(value, int):
			result = value
		elif value is None:
			result = default
		else:
			result = int(str(value).strip())
	except (TypeError, ValueError):
		return default
	if min_value is not None:
		result = max(min_value, result)
	if max_value is not None:
		result = min(max_value, result)
	return result


class TranslationProgress:
	def __init__(self):
		self.progress = 0
		self.status = "Ready"
		self.api_calls = 0
		self.cached = 0
		self.messages: list[str] = []
		self.summary: Optional[str] = None

	def update(
		self,
		*,
		progress: Optional[int] = None,
		status: Optional[str] = None,
		api_calls: Optional[int] = None,
		cached: Optional[int] = None,
		message: Optional[str] = None,
		summary: Optional[str] = None,
	) -> None:
		if progress is not None:
			self.progress = progress
		if status is not None:
			self.status = status
		if api_calls is not None:
			self.api_calls = api_calls
		if cached is not None:
			self.cached = cached
		if message:
			self.messages.append(message)
			logger.info(message)
		if summary is not None:
			self.summary = summary

	def _payload(self, *, download_url: Optional[str] = None) -> Dict[str, Optional[str]]:
		data: Dict[str, Optional[str]] = {
			"progress": self.progress,
			"status": self.status,
			"apiCalls": self.api_calls,
			"cached": self.cached,
			"message": self.messages[-1] if self.messages else None,
		}
		if download_url:
			data["downloadUrl"] = download_url
		if self.summary is not None:
			data["summary"] = self.summary
		return data

	def to_json(self) -> str:
		return json.dumps(self._payload())

	def final_json(self, download_url: Optional[str] = None) -> str:
		self.progress = 100
		return json.dumps(self._payload(download_url=download_url))


def _save_upload(file: UploadFile, destination: Path) -> None:
	size = 0
	with destination.open("wb") as out:
		while True:
			chunk = file.file.read(1024 * 1024)
			if not chunk:
				break
			size += len(chunk)
			if size > MAX_UPLOAD_BYTES:
				raise HTTPException(status_code=413, detail="Uploaded file too large")
			out.write(chunk)


def _cleanup_old_files() -> None:
	while True:
		try:
			now = time.time()
			for child in UPLOAD_FOLDER.glob("*"):
				try:
					if child.is_file() and now - child.stat().st_mtime > 30 * 60:
						child.unlink(missing_ok=True)
				except FileNotFoundError:
					continue
			expired = [k for k, (_, _, created) in TEMP_PDF_DOWNLOADS.items() if now - created > 30 * 60]
			for token in expired:
				TEMP_PDF_DOWNLOADS.pop(token, None)
		except Exception as exc:  # pragma: no cover
			logger.error("Cleanup failure: %s", exc)
		time.sleep(10 * 60)


cleanup_thread = threading.Thread(target=_cleanup_old_files, daemon=True)
cleanup_thread.start()


def _stage_pdf_download(pdf_path: Path, download_name: str) -> str:
	with pdf_path.open("rb") as fh:
		data = fh.read()
	token = str(uuid.uuid4())
	TEMP_PDF_DOWNLOADS[token] = (data, download_name, time.time())
	return token


def _build_cli_args(
	*,
	input_pdf: str,
	output_pdf: str,
	target_lang: str,
	source_lang: str,
	model: str,
	ollama_model: str,
	ollama_url: str,
	api_key: Optional[str],
	pages: Optional[str],
	no_text_layer: bool,
	no_optimize: bool,
	simple_context: bool,
	verbose: bool,
	max_workers: int,
	sequential: bool,
) -> SimpleNamespace:
	return SimpleNamespace(
		input_pdf=input_pdf,
		output_pdf=output_pdf,
		target_lang=target_lang,
		source_lang=source_lang,
		model=model,
		ollama_model=ollama_model,
		ollama_url=ollama_url,
		api_key=api_key,
		benchmark=False,
		verbose=verbose,
		pages=pages,
		no_text_layer=no_text_layer,
		no_optimize=no_optimize,
		simple_context=simple_context,
		intelligent_context=True,
		max_workers=max_workers,
		sequential=sequential,
	)


@app.get("/health")
def health() -> Dict[str, str]:
	return {"status": "ok"}


@app.get("/")
def root():
	if WEB_DIR.exists():
		index_path = WEB_DIR / "index.html"
		if index_path.exists():
			return FileResponse(str(index_path))
	return {"status": "ok"}


@app.get("/download-pdf-temp/{token}")
def download_pdf_temp(token: str):
	item = TEMP_PDF_DOWNLOADS.pop(token, None)
	if not item:
		raise HTTPException(status_code=404, detail="File not found or expired")
	data, filename, _ = item
	stream = io.BytesIO(data)
	return StreamingResponse(
		stream,
		media_type="application/pdf",
		headers={"Content-Disposition": f'attachment; filename="{filename}"'},
	)


@app.get("/download/{filename}")
def download_docx(filename: str, background_tasks: BackgroundTasks):
	download_path = UPLOAD_FOLDER / f"download_{filename}.docx"
	if not download_path.exists():
		raise HTTPException(status_code=404, detail="File not found or processing incomplete")
	background_tasks.add_task(download_path.unlink, missing_ok=True)
	return FileResponse(
		str(download_path),
		media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		filename=f"translated_{filename}.docx",
	)




@app.post("/translate-pdf")
async def translate_pdf(
	file: UploadFile = File(...),
	targetLang: str = Form("hindi"),
	sourceLang: str = Form("english"),
	model: str = Form("gemini"),
	pages: Optional[str] = Form(None),
	noTextLayer: Optional[bool] = Form(False),
	noOptimize: Optional[bool] = Form(False),
	simpleContext: Optional[bool] = Form(False),
	verbose: Optional[bool] = Form(False),
	apiKey: Optional[str] = Form(None),
	ollamaModel: str = Form("gemma3:latest"),
	ollamaUrl: str = Form("http://localhost:11434"),
	parallelPages: Optional[bool] = Form(True),
	maxWorkers: Optional[int] = Form(10),
):
	if not file or not file.filename:
		raise HTTPException(status_code=400, detail="No file provided")
	if not file.filename.lower().endswith(".pdf"):
		raise HTTPException(status_code=400, detail="Invalid file type. Please upload a PDF file.")

	original_filename = os.path.basename(file.filename)
	input_path = UPLOAD_FOLDER / original_filename
	output_path = UPLOAD_FOLDER / f"translated_{uuid.uuid4().hex}.pdf"

	model_normalized = model.lower()
	env_api_key = os.environ.get("GEMINI_API_KEY")
	if not apiKey and env_api_key:
		apiKey = env_api_key
	if model_normalized == "gemini" and not apiKey:
		raise HTTPException(
			status_code=400,
			detail="Gemini model selected but no API key provided. Supply apiKey form field or set GEMINI_API_KEY in the environment.",
		)

	try:
		_save_upload(file, input_path)
		# Ensure file is flushed to disk before PdfReader touches it
		os.stat(input_path)
	except HTTPException:
		raise
	except Exception as exc:  # pragma: no cover
		raise HTTPException(status_code=500, detail=f"Failed to store upload: {exc}") from exc

	try:
		selected_pages = parse_page_selection(pages) if pages else None
	except ValueError as exc:
		input_path.unlink(missing_ok=True)
		raise HTTPException(status_code=400, detail=f"Invalid page selection: {exc}") from exc

	def event_stream():
		progress = TranslationProgress()
		translation_complete = False
		translation_error: Optional[str] = None
		download_token: Optional[str] = None

		progress.update(status="Starting PDF translation...", progress=1, message="Validating and preparing PDF")
		yield progress.to_json() + "\n"

		def progress_callback(current: int, total: int) -> None:
			if total <= 0:
				return
			percent = 5 + int((current / total) * 90)
			progress.update(progress=min(percent, 95), status=f"Translating pages ({current}/{total})...")

		def run_translation():
			nonlocal translation_complete, translation_error, download_token
			max_workers = _int_from_form(maxWorkers, 10, min_value=1, max_value=64)
			parallel_enabled = _bool_from_form(parallelPages, True)
			try:
				args = _build_cli_args(
					input_pdf=str(input_path),
					output_pdf=str(output_path),
					target_lang=targetLang,
					source_lang=sourceLang,
					model=model_normalized,
					ollama_model=ollamaModel,
					ollama_url=ollamaUrl,
					api_key=apiKey,
					pages=pages,
					no_text_layer=_bool_from_form(noTextLayer),
					no_optimize=_bool_from_form(noOptimize),
					simple_context=_bool_from_form(simpleContext),
					verbose=_bool_from_form(verbose),
					max_workers=max_workers,
					sequential=not parallel_enabled,
				)
				result = execute_translation(
					args,
					selected_pages=selected_pages,
					benchmark=None,
					translation_client=None,
					progress_callback=progress_callback,
					quiet=True,
					api_key=apiKey,
				)
				stats = result.get("cache_stats", {}) if isinstance(result, dict) else {}
				cache_size = int(stats.get("cache_size", 0))
				progress.update(api_calls=cache_size, cached=cache_size)
				download_name = f"translated_{Path(original_filename).stem}.pdf"
				download_token = _stage_pdf_download(output_path, download_name)
				translation_complete = True
			except (PDFParseError, TranslationClientError, PageSelectionError) as exc:
				translation_error = str(exc)
				translation_complete = False
			except Exception as exc:  # pragma: no cover
				translation_error = str(exc)
				translation_complete = False

		worker = threading.Thread(target=run_translation, daemon=True)
		worker.start()

		last_emit = time.time()
		while worker.is_alive():
			now = time.time()
			if now - last_emit >= 1.0:
				yield progress.to_json() + "\n"
				last_emit = now
			time.sleep(0.1)

		final_download_url = None
		if translation_complete and download_token:
			final_download_url = f"/download-pdf-temp/{download_token}"
			progress.update(status="Translation completed", message="PDF translation completed successfully!")
		elif translation_error:
			progress.update(status="Error", message=f"Translation failed: {translation_error}")
		else:
			progress.update(status="Unknown State", message="Translation process ended unexpectedly.")

		yield progress.final_json(download_url=final_download_url) + "\n"

		input_path.unlink(missing_ok=True)
		output_path.unlink(missing_ok=True)

	return StreamingResponse(
		event_stream(),
		media_type="text/event-stream",
		headers={
			"Cache-Control": "no-cache",
			"Connection": "keep-alive",
			"X-Accel-Buffering": "no",
		},
	)


@app.post("/summarize-docx")
async def summarize_docx_endpoint(
	file: UploadFile = File(...),
	targetLang: str = Form("english"),
):
	if not file or not file.filename:
		raise HTTPException(status_code=400, detail="No file provided")
	if not file.filename.lower().endswith(".docx"):
		raise HTTPException(status_code=400, detail="Invalid file type. Please upload a DOCX file.")

	input_path = UPLOAD_FOLDER / os.path.basename(file.filename)
	try:
		_save_upload(file, input_path)
	except HTTPException:
		raise
	except Exception as exc:
		raise HTTPException(status_code=500, detail=f"Failed to store upload: {exc}") from exc

	def event_stream():
		progress = TranslationProgress()
		summary_complete = False
		summary_error: Optional[str] = None

		progress.update(status="Starting DOCX summarization...", progress=1, message="Reading and preparing DOCX")
		yield progress.to_json() + "\n"

		def run_summary():
			nonlocal summary_complete, summary_error
			try:
				client = SummaryClient()
				summary_text = client.summarize_docx(str(input_path), target_language=targetLang)
				progress.update(status="Completed", message="DOCX summary generated", summary=summary_text)
				summary_complete = True
			except Exception as exc:
				summary_error = str(exc)
				summary_complete = False

		worker = threading.Thread(target=run_summary, daemon=True)
		worker.start()

		last_emit = time.time()
		dots = 0
		while worker.is_alive():
			now = time.time()
			if now - last_emit >= 1.0:
				dots = (dots + 1) % 4
				progress.update(status="Summarizing" + "." * dots)
				yield progress.to_json() + "\n"
				last_emit = now
			time.sleep(0.1)

		if summary_complete:
			yield progress.final_json() + "\n"
		elif summary_error:
			progress.update(status="Error", message=f"Summary failed: {summary_error}")
			yield progress.final_json() + "\n"
		else:
			progress.update(status="Unknown State", message="Summary process ended unexpectedly.")
			yield progress.final_json() + "\n"

		input_path.unlink(missing_ok=True)

	return StreamingResponse(
		event_stream(),
		media_type="text/event-stream",
		headers={
			"Cache-Control": "no-cache",
			"Connection": "keep-alive",
			"X-Accel-Buffering": "no",
		},
	)


@app.post("/summarize-pdf")
async def summarize_pdf_endpoint(
	file: UploadFile = File(...),
	targetLang: str = Form("english"),
):
	if not file or not file.filename:
		raise HTTPException(status_code=400, detail="No file provided")
	if not file.filename.lower().endswith(".pdf"):
		raise HTTPException(status_code=400, detail="Invalid file type. Please upload a PDF file.")

	input_path = UPLOAD_FOLDER / os.path.basename(file.filename)
	try:
		_save_upload(file, input_path)
	except HTTPException:
		raise
	except Exception as exc:
		raise HTTPException(status_code=500, detail=f"Failed to store upload: {exc}") from exc

	def event_stream():
		progress = TranslationProgress()
		summary_complete = False
		summary_error: Optional[str] = None

		progress.update(status="Starting PDF summarization...", progress=1, message="Reading and preparing PDF")
		yield progress.to_json() + "\n"

		def run_summary():
			nonlocal summary_complete, summary_error
			try:
				client = SummaryClient()
				summary_text = client.summarize_pdf(str(input_path), target_language=targetLang)
				progress.update(status="Completed", message="PDF summary generated", summary=summary_text)
				summary_complete = True
			except Exception as exc:
				summary_error = str(exc)
				summary_complete = False

		worker = threading.Thread(target=run_summary, daemon=True)
		worker.start()

		last_emit = time.time()
		dots = 0
		while worker.is_alive():
			now = time.time()
			if now - last_emit >= 1.0:
				dots = (dots + 1) % 4
				progress.update(status="Summarizing" + "." * dots)
				yield progress.to_json() + "\n"
				last_emit = now
			time.sleep(0.1)

		if summary_complete:
			yield progress.final_json() + "\n"
		elif summary_error:
			progress.update(status="Error", message=f"Summary failed: {summary_error}")
			yield progress.final_json() + "\n"
		else:
			progress.update(status="Unknown State", message="Summary process ended unexpectedly.")
			yield progress.final_json() + "\n"

		input_path.unlink(missing_ok=True)

	return StreamingResponse(
		event_stream(),
		media_type="text/event-stream",
		headers={
			"Cache-Control": "no-cache",
			"Connection": "keep-alive",
			"X-Accel-Buffering": "no",
		},
	)


@app.post("/export-summary")
async def export_summary(data: Dict[str, str]):
	summary_text = data.get("summary") if data else None
	if not summary_text:
		return JSONResponse({"error": "No summary text provided"}, status_code=400)
	doc = Document()
	doc.add_paragraph(summary_text)
	stream = io.BytesIO()
	doc.save(stream)
	stream.seek(0)
	return StreamingResponse(
		stream,
		media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		headers={"Content-Disposition": 'attachment; filename="document_summary.docx"'},
	)


@app.post("/clear-cache")
def clear_cache():
	count = len(translation_cache)
	translation_cache.clear()
	return {"message": f"Cleared {count} cached translations.", "status": "success"}


@app.post("/api/tts")
def api_tts(data: Dict[str, str]):
	try:
		voice_name = (data.get("voiceName") or "Enceladus").strip()
		emotion = (data.get("emotion") or "Say cheerfully:").strip()
		content = (data.get("content") or "").strip()
		if not content:
			raise HTTPException(status_code=400, detail="Content is required")
		if not emotion.endswith(":"):
			emotion = emotion + ":"
		tts_prompt = f"{emotion} {content}"
		try:
			from google import genai as google_genai
			from google.genai import types as genai_types  # type: ignore
		except Exception as exc:
			raise HTTPException(status_code=500, detail=f"Google GenAI SDK not available: {exc}") from exc
		client = google_genai.Client()
		start_time = time.time()
		response = client.models.generate_content(
			model="gemini-2.5-flash-preview-tts",
			contents=tts_prompt,
			config=genai_types.GenerateContentConfig(
				response_modalities=["AUDIO"],
				speech_config=genai_types.SpeechConfig(
					voice_config=genai_types.VoiceConfig(
						prebuilt_voice_config=genai_types.PrebuiltVoiceConfig(
							voice_name=voice_name,
						)
					)
				),
			),
		)
		latency_ms = int((time.time() - start_time) * 1000)
		try:
			usage_meta = getattr(response, "usage_metadata", None)
			if log_gemini_usage is not None:
				log_gemini_usage(
					context="tts.generate",
					model="gemini-2.5-flash-preview-tts",
					usage_metadata=usage_meta,
					latency_ms=latency_ms,
					extra={"voice": voice_name, "content_chars": len(tts_prompt)},
				)
		except Exception:
			pass
		audio_data = response.candidates[0].content.parts[0].inline_data.data
		wav_buffer = io.BytesIO()
		with wave.open(wav_buffer, "wb") as wf:
			wf.setnchannels(1)
			wf.setsampwidth(2)
			wf.setframerate(24000)
			wf.writeframes(audio_data)
		wav_buffer.seek(0)
		return StreamingResponse(
			wav_buffer,
			media_type="audio/wav",
			headers={'Content-Disposition': 'inline; filename="speech.wav"'},
		)
	except HTTPException:
		raise
	except Exception as exc:
		logger.exception("TTS generation failed")
		raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/translate")
async def translate_docx(
	file: UploadFile = File(...),
	targetLang: str = Form("hindi"),
	engine: str = Form("gemini"),
	generateSummary: Optional[bool] = Form(False),
	firstPageOnly: Optional[bool] = Form(False),
	tone: str = Form("professional"),
	pdfEngine: str = Form("pdf2docx"),
	max_total_chars: Optional[str] = Form(None),
):
	if not file or not file.filename:
		raise HTTPException(status_code=400, detail="No file provided")
	lower = file.filename.lower()
	if not (lower.endswith(".docx") or lower.endswith(".pdf")):
		raise HTTPException(status_code=400, detail="Invalid file type. Please upload a DOCX or PDF file.")

	original_filename = os.path.basename(file.filename)
	input_path = UPLOAD_FOLDER / original_filename
	try:
		_save_upload(file, input_path)
	except HTTPException:
		raise
	except Exception as exc:
		raise HTTPException(status_code=500, detail=f"Failed to store upload: {exc}") from exc

	docx_path = input_path
	first_page_only = _bool_from_form(firstPageOnly)
	if lower.endswith(".pdf"):
		if pdfEngine.lower() != "pdf2docx":
			raise HTTPException(status_code=400, detail=f"Unsupported PDF conversion engine: {pdfEngine}")
		docx_path = UPLOAD_FOLDER / f"{Path(original_filename).stem}_{uuid.uuid4().hex}.docx"
		start = 0 if first_page_only else None
		end = 1 if first_page_only else None
		try:
			convert_pdf_to_docx_pdf2docx(str(input_path), str(docx_path), start=start, end=end)
		except Exception as exc:
			input_path.unlink(missing_ok=True)
			docx_path.unlink(missing_ok=True)
			raise HTTPException(status_code=500, detail=f"PDF conversion failed: {exc}") from exc
		input_path.unlink(missing_ok=True)

	output_path = UPLOAD_FOLDER / f"translated_{uuid.uuid4().hex}.docx"
	download_base = f"{Path(original_filename).stem}_{uuid.uuid4().hex[:8]}"
	download_path = UPLOAD_FOLDER / f"download_{download_base}.docx"
	engine_normalized = (engine or "gemini").lower()
	generate_summary = _bool_from_form(generateSummary)
	max_chars = None
	if max_total_chars:
		try:
			max_chars = int(str(max_total_chars))
		except ValueError:
			max_chars = None

	def event_stream():
		progress = TranslationProgress()
		translation_complete = False
		translation_error: Optional[str] = None

		try:
			progress.update(status="Analyzing document structure...", progress=1)
			yield progress.to_json() + "\n"
			temp_doc = Document(str(docx_path))
			count = len(temp_doc.paragraphs)
			for table in temp_doc.tables:
				for row in table.rows:
					for cell in row.cells:
						count += len(cell.paragraphs)
			for section in temp_doc.sections:
				if section.header:
					count += len(section.header.paragraphs)
				if section.footer:
					count += len(section.footer.paragraphs)
			total_paragraphs = max(1, count)
			progress.update(message=f"Document has approx. {total_paragraphs} paragraphs to process.")
			yield progress.to_json() + "\n"
		except Exception:
			progress.update(message="Could not pre-calculate total paragraphs. Progress may be less accurate.")
			yield progress.to_json() + "\n"

		def update_progress_callback(processed: int, total: int) -> None:
			base_progress = 10
			max_progress = 95
			if total > 0:
				percent = base_progress + int(((processed / total) * (max_progress - base_progress)))
			else:
				percent = base_progress
			progress.update(progress=min(max_progress, percent), status=f"Translating ({processed}/{total})...")

		def run_translation():
			nonlocal translation_complete, translation_error
			try:
				result = translate_docx_advanced(
					str(docx_path),
					str(output_path),
					target_language=targetLang,
					engine=engine_normalized,
					tone=tone,
					progress_callback=update_progress_callback,
					max_total_chars=max_chars if max_chars is not None else 5000,
				)
				if result:
					shutil.copy2(output_path, download_path)
					identical = False
					try:
						identical = filecmp.cmp(str(docx_path), str(download_path), shallow=False)
					except Exception:
						identical = False
					if identical:
						translation_error = "Translation produced an output identical to the input (no changes detected)."
						download_path.unlink(missing_ok=True)
					else:
						translation_complete = True
						if generate_summary:
							try:
								client = SummaryClient()
								summary_text = client.summarize_docx(str(download_path), target_language=targetLang)
								progress.update(summary=summary_text)
							except Exception as exc:
								logger.warning("Summary generation failed: %s", exc)
				else:
					translation_error = "Translation was aborted or failed."
			except Exception as exc:
				translation_error = str(exc)

		worker = threading.Thread(target=run_translation, daemon=True)
		worker.start()

		last_emit = time.time()
		while worker.is_alive():
			now = time.time()
			if now - last_emit >= 1.0:
				yield progress.to_json() + "\n"
				last_emit = now
			time.sleep(0.1)

		final_download_url = None
		if translation_complete:
			progress.update(
				status="Translation completed",
				message="Document translation completed successfully!",
				api_calls=len(translation_cache),
				cached=len(translation_cache),
			)
			final_download_url = f"/download/{download_base}"
		elif translation_error:
			progress.update(status="Error", message=f"Translation failed: {translation_error}")
		else:
			progress.update(status="Unknown State", message="Translation process ended unexpectedly.")

		yield progress.final_json(download_url=final_download_url) + "\n"

		if not translation_complete:
			try:
				download_path.unlink(missing_ok=True)
			except Exception:
				pass

		for path in {docx_path, output_path}:
			try:
				path.unlink(missing_ok=True)
			except Exception:
				continue

	return StreamingResponse(
		event_stream(),
		media_type="text/event-stream",
		headers={
			"Cache-Control": "no-cache",
			"Connection": "keep-alive",
			"X-Accel-Buffering": "no",
		},
	)

