<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/29b67a38-0401-4a53-bf2c-5e6794f49cc7

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Hybrid AI anime visuals

FrameLine now includes an optional hybrid visual-generation workflow:

1. Generate a shared character reference sheet from the current story.
2. Generate a distinct AI anime still for every storyboard scene, using that reference sheet to guide recurring character identity.
3. Use **Animate key scenes** to select up to two action/transformation/emotional highlights and turn their stills into short video clips. Individual scene cards also have an **Animate** action.
4. Generated images and clips are attached to the existing scene media pipeline, so the current camera motion, captions, voiceover, preview and MP4 export workflow remains in place.

### API configuration

Set `GEMINI_API_KEY` on the server. Optional model overrides:

- `GEMINI_IMAGE_MODEL` (default: `gemini-3.1-flash-image`)
- `GEMINI_VIDEO_MODEL` (default: `gemini-omni-1.2-flash`)

Image generation uses Gemini's image-capable `generateContent` API. Short video generation uses Gemini Omni through the `v1beta` Interactions API. Video generation may require an eligible paid Gemini API project and available credits. It is intentionally limited to selected scenes because video generation is significantly more expensive than still-image generation.

The API key is read only by the Express server and is never sent to the browser. Do not commit `.env` or paste API keys into source files.
