"""gen.py OUT PROMPT ASPECT [REF...] - one image from Gemini 3 Pro Image."""
import json, os, sys
from io import BytesIO
from PIL import Image
from google import genai
from google.genai import types
out, prompt, aspect, refs = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
key = json.load(open(os.path.expanduser('~/.claude/plugins/cache/emdashcodes-claude-code-plugins/nano-banana-image-editor/1.0.1/.nano-banana-config.json')))['gemini']['apiKey']
c = genai.Client(api_key=key)
cfg = types.GenerateContentConfig(response_modalities=['TEXT', 'IMAGE'], image_config=types.ImageConfig(aspect_ratio=aspect, image_size='2K'))
r = c.models.generate_content(model='gemini-3-pro-image', contents=[prompt] + [Image.open(p) for p in refs], config=cfg)
for part in r.candidates[0].content.parts:
    if part.inline_data:
        Image.open(BytesIO(part.inline_data.data)).save(out); print('saved', out); break
else:
    print('no image', r.text)
