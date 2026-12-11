#!/bin/bash
# Полная сборка ролика: звук, рендер в 4 потока, склейка.
set -e
cd "$(dirname "$0")"
node gen_audio.js
for p in 0 1 2 3; do node render.js video 30 $p 4 & done; wait
S=(500 9720 24140 35770 45650 58010 64910)
IN=""; F=""
for i in 0 1 2 3 4 5 6; do IN="$IN -i audio/s$((i+1)).mp3"; F="$F[$i]aresample=44100,aformat=channel_layouts=mono,adelay=${S[$i]}[v$i];"; done
ffmpeg -y -loglevel error $IN -i build/music.wav -i build/sfx.wav -filter_complex "${F}[v0][v1][v2][v3][v4][v5][v6]amix=inputs=7:normalize=0,apad=whole_dur=78.09,asplit=2[voice][key];[7]volume=0.55[m];[m][key]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=400[duck];[voice][duck][8]amix=inputs=3:normalize=0,atrim=0:78.09,loudnorm=I=-14:TP=-1.5:LRA=11[out]" -map "[out]" -ar 44100 -ac 2 -c:a pcm_s16le build/mix.wav
printf "file 'part%d.mp4'\n" 0 1 2 3 > build/list.txt
ffmpeg -y -loglevel error -f concat -safe 0 -i build/list.txt -i build/mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart ../три_правила_1986_3d.mp4
