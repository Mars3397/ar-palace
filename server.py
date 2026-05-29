import os
# Disable macOS memory stack logging to eliminate MallocStackLogging warnings
os.environ["MallocStackLogging"] = "0"

import warnings
# Ignore PyTorch hardware warnings
warnings.filterwarnings("ignore", category=UserWarning)
# Ignore urllib3 SSL warnings
warnings.filterwarnings("ignore", module="urllib3")
# Ignore diffusers FutureWarning regarding upcast_vae deprecation
warnings.filterwarnings("ignore", category=FutureWarning, module="diffusers")

import io
import base64
import whisper
import torch
from diffusers import AutoPipelineForText2Image
from flask import Flask, request, jsonify
from flask_cors import CORS
from rembg import remove, new_session  

def pick_device():
    if torch.backends.mps.is_available():
        return torch.device("mps")
    if torch.cuda.is_available():
        return torch.device("cuda")
    return torch.device("cpu")

DEVICE = pick_device()

app = Flask(__name__)
CORS(app)

print("[INIT] Loading Whisper model (base)...")
model = whisper.load_model("base") 

print(f"[INIT] Loading SDXL-Turbo model (device: {DEVICE})...")
# Reverted to SDXL-Turbo for maximum speed
if DEVICE.type == "cpu":
    pipe = AutoPipelineForText2Image.from_pretrained(
        "stabilityai/sdxl-turbo",
        torch_dtype=torch.float32,
    )
else:
    pipe = AutoPipelineForText2Image.from_pretrained(
        "stabilityai/sdxl-turbo",
        torch_dtype=torch.float16,
        variant="fp16",
    )

pipe.to(DEVICE)

print("[INIT] Loading Rembg model (isnet-general)...")
# Kept 'isnet-general' for high-precision segmentation
rembg_session = new_session("isnet-general")

print("[INIT] All models loaded successfully. Server is ready.")

@app.route('/api/transcribe', methods=['POST'])
def transcribe_audio():
    if 'audio' not in request.files:
        print("[ERROR] No audio file provided.")
        return jsonify({'error': 'No audio file provided'}), 400

    audio_file = request.files['audio']
    # Get mode from frontend (default to 'create')
    mode = request.form.get('mode', 'create')
    temp_filename = "temp_recording.webm"
    
    try:
        audio_file.save(temp_filename)
        
        print(f"[REQ] Audio received. Mode: {mode}. Transcribing...")
        result = model.transcribe(temp_filename, fp16=False, language="en")
        raw_text = result["text"].strip()
        clean_text = raw_text.rstrip('.,!?。，！？')
        
        if not clean_text:
            print("[ERROR] Could not recognize speech.")
            return jsonify({'error': 'not recognize'}), 400

        print(f"[REQ] Transcription success: '{clean_text}'")

        # Ultra-fast response for Recall mode
        if mode == 'recall':
            return jsonify({'text': clean_text})

        print(f"[REQ] Generating image for: '{clean_text}'...")
        
        # Optimized prompt for Turbo
        prompt = f"A single, physical 3D object metaphorically symbolizing [{clean_text}]. Designed as a solitary glossy app icon, perfectly centered, isolated on a pure white background. Vibrant colors, stylized, solid unified mass, highly detailed, no text."

        # Reverted parameters for SDXL-Turbo
        image = pipe(
            prompt=prompt, 
            num_inference_steps=3,       # Back to 3 steps for extreme speed
            guidance_scale=0.0           # Required for Turbo
        ).images[0]

        print("[REQ] Removing background with Alpha Matting...")
        
        # Kept Alpha Matting for smooth edges
        transparent_image = remove(
            image, 
            session=rembg_session,
            alpha_matting=True,
            alpha_matting_foreground_threshold=240,
            alpha_matting_background_threshold=10,
            alpha_matting_erode_size=5
        )

        print("[REQ] Processing complete. Sending response...")

        buffered = io.BytesIO()
        transparent_image.save(buffered, format="PNG")
        img_base64_str = base64.b64encode(buffered.getvalue()).decode("utf-8")
        
        return jsonify({
            'text': clean_text,
            'image': img_base64_str
        })
        
    except Exception as e:
        print(f"[ERROR] Exception occurred: {e}")
        return jsonify({'error': str(e)}), 500
        
    finally:
        # Clean up temporary audio file after processing
        if os.path.exists(temp_filename):
            os.remove(temp_filename)

if __name__ == '__main__':
    app.run(port=3000, debug=False)