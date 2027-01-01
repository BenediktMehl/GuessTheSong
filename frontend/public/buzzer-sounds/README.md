# Buzzer Sounds

This folder contains MP3 sound files for the player sound picker.

## How to Use

1. **Add sounds**: Simply drop `.mp3` files into this folder
2. **Remove sounds**: Delete any `.mp3` files you no longer want
3. **No code changes needed**: The application will automatically discover and use all MP3 files in this folder

## Requirements

- **File format**: MP3 (`.mp3` extension)
- **File naming**: Any name is fine, but avoid special characters and spaces
- **File size**: Recommended to keep files under 500KB for faster loading

## How It Works

- Players can preview and save a sound on their device. The default picks a random sound when they join.
- The selected sound is preloaded and played locally on press, before the buzz is sent to the host. Trim leading silence from new clips to keep the feedback immediate.
- The filename without the extension is used as the label unless a display name is supplied in `src/utils/buzzerSounds.ts`.
- With no MP3 files the game works silently.

## Example

```
buzzer-sounds/
  ├── buzzer1.mp3
  ├── buzzer2.mp3
  ├── buzzer3.mp3
  └── custom-sound.mp3
```

