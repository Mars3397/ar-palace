import warnings
warnings.filterwarnings("ignore", category=UserWarning)
warnings.filterwarnings("ignore", module="urllib3")
warnings.filterwarnings("ignore", category=FutureWarning, module="diffusers")

import os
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

print("[INIT] Loading Rembg model (u2netp)...")
rembg_session = new_session("u2netp")

print("[INIT] All models loaded successfully. Server is ready.")

@app.route('/api/transcribe', methods=['POST'])
def transcribe_audio():
    if 'audio' not in request.files:
        print("[ERROR] No audio file provided.")
        return jsonify({'error': 'No audio file provided'}), 400

    audio_file = request.files['audio']
    temp_filename = "temp_recording.webm"
    
    try:
        audio_file.save(temp_filename)
        
        print("[REQ] Audio received. Transcribing...")
        result = model.transcribe(temp_filename, fp16=False, language="en")
        raw_text = result["text"].strip()
        clean_text = raw_text.rstrip('.,!?。，！？')
        
        if not clean_text:
            print("[ERROR] Could not recognize speech.")
            return jsonify({'error': 'not recognize'}), 400

        print(f"[REQ] Transcription success: '{clean_text}'")
        print(f"[REQ] Generating image for: '{clean_text}'...")
        
        prompt = f"3D centered solid icon of [{clean_text}], vibrant colors, glossy, stylized, single object, compact shape, no hollow, no cutout, no gaps, soft shadow, white background, app icon"
        
        image = pipe(
            prompt=prompt, 
            num_inference_steps=3, 
            guidance_scale=0.0
        ).images[0]

        print("[REQ] Removing background...")
        
        transparent_image = remove(image, session=rembg_session)

        print("[REQ] Processing complete. Sending response...")

        buffered = io.BytesIO()
        transparent_image.save(buffered, format="PNG")
        # image.save(buffered, format="PNG")
        img_base64_str = base64.b64encode(buffered.getvalue()).decode("utf-8")
        
        return jsonify({
            'text': clean_text,
            'image': img_base64_str
        })
        
    except Exception as e:
        print(f"[ERROR] Exception occurred: {e}")
        return jsonify({'error': str(e)}), 500
        
    finally:
        if os.path.exists(temp_filename):
            os.remove(temp_filename)

if __name__ == '__main__':
    app.run(port=3000, debug=False)