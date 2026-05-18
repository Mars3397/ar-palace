import os
import torch
from diffusers import AutoPipelineForText2Image

def generate_local_image(prompt, output_folder="./generated_images", filename="output.png"):
    # 1. 建立輸出資料夾
    os.makedirs(output_folder, exist_ok=True)
    
    # 2. 設定模型 ID（SD-Turbo 是目前速度最快的小型模型之一）
    model_id = "stabilityai/sd-turbo"
    
    print("正在載入模型（若首次執行需耗時下載）...")
    # 使用 float16 減少記憶體佔用，並載入 fp16 變體
    pipe = AutoPipelineForText2Image.from_pretrained(
        model_id, 
        torch_dtype=torch.float16, 
        variant="fp16"
    )
    
    # 3. 將模型移至 M4 Mac 的 GPU (MPS) 進行硬體加速
    pipe.to("mps")
    
    print(f"正在生成圖片，提示詞: '{prompt}'...")
    # SD-Turbo 核心設定：num_inference_steps 設為 1，guidance_scale 設為 0.0
    image = pipe(
        prompt=prompt, 
        num_inference_steps=1, 
        guidance_scale=0.0
    ).images[0]
    
    # 4. 儲存圖片
    output_path = os.path.join(output_folder, filename)
    image.save(output_path)
    
    print(f"成功！圖片已儲存至: {output_path}")

if __name__ == "__main__":
    # 測試程式碼
    user_prompt = "please generate a image with telephone with no background. Place the item in the middle of the image to make it look like in 3D. Don't make the style too realistic"
    generate_local_image(prompt=user_prompt)