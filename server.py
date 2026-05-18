import os
import whisper
import re
from flask import Flask, request, jsonify
from flask_cors import CORS
import time

app = Flask(__name__)
# 允許跨網域請求
CORS(app)

print("⏳ 正在載入 Whisper 模型 (初次載入需時較長，請稍候)...")
# 我們使用 "base" 模型，體積小、速度快，非常適合開發驗證
model = whisper.load_model("base") 
print("✅ 模型載入完成！伺服器準備就緒。")

@app.route('/api/transcribe', methods=['POST'])
def transcribe_audio():
    # 檢查前端是否有傳送 'audio' 檔案過來
    if 'audio' not in request.files:
        return jsonify({'error': 'No audio file provided'}), 400

    audio_file = request.files['audio']
    temp_filename = "temp_recording.webm"
    
    try:
        # 將前端傳來的音檔暫存到本地
        audio_file.save(temp_filename)
        
        print("🎙️ 收到語音，開始進行 AI 辨識...")
        # 進行語音辨識 (fp16=False 避免在沒有強大 GPU 的 Mac 上跳警告)
        result = model.transcribe(temp_filename, fp16=False, language="en")
        raw_text = result["text"].strip()
        
        # 🧹 黑魔法：使用 rstrip 移除字串「結尾」的標點符號
        clean_text = raw_text.rstrip('.,!?。，！？')
        
        print(f"✨ 辨識成功：{clean_text}")

        # sleep 5 second to simulate the process of generating the image
        time.sleep(5)
        
        return jsonify({'text': clean_text})
        
    except Exception as e:
        print(f"❌ 辨識過程發生錯誤：{e}")
        return jsonify({'error': str(e)}), 500
        
    finally:
        # 處理完畢後，把暫存的音檔刪除，保持乾淨
        if os.path.exists(temp_filename):
            os.remove(temp_filename)

if __name__ == '__main__':
    # 跑在 port 3000，這樣前端 Vite 的 Proxy 就完全不用改！
    app.run(port=3000, debug=False)