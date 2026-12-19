#!/usr/bin/env bash
set -euo pipefail

out_dir="public/videos/templates"
font="/usr/share/fonts/opentype/urw-base35/NimbusSans-Regular.otf"
font_bold="/usr/share/fonts/opentype/urw-base35/NimbusSans-Bold.otf"
mkdir -p "$out_dir"

files=(editorial-cream luxury-infographic news-headline product-review drama-story finance-data real-estate education-slides viral-tiktok kinetic-type top-ranking timeline-history podcast-audiogram travel-map tech-launch quote-cinematic)
titles=("EDITORIAL" "LUXURY DATA" "TIN TUC 60S" "REVIEW THAT" "CHUYEN HOM NAY" "FINANCE DATA" "BAT DONG SAN" "HOC NHANH" "VIRAL NOW" "KINETIC TYPE" "TOP 10" "TIMELINE" "PODCAST" "TRAVEL MAP" "TECH LAUNCH" "QUOTE CINEMATIC")
subs=("Trang bao toi gian" "Con so biet ke chuyen" "Dung bo lo hom nay" "3 ly do dang mua" "Mot cau chuyen ngan" "Hieu so lieu trong 60 giay" "Du an dang chu y" "Moi ngay mot kien thuc" "Caption lon nhip nhanh" "Chu chay theo am nhac" "Bang xep hang hom nay" "Nhung cot moc dang nho" "Mot goc nhin moi" "Di qua nhung mien dat" "Tuong lai bat dau" "Cham lai mot nhip")
bgs=(f4ead8 090b10 10182b 191225 210d18 071321 11100f 10251f 090918 17102c 101522 24140e 10141c 08212a 050b1d 151515)
accents=(b83a2f d7ff35 ff355e ffbd2e ff4869 27d7ff d7b46a 51e59b ff43d1 9d6cff ffcc35 ff7043 62d7ff 42e6d4 667cff f1d18a)
inks=(18130f f5f7ef ffffff ffffff ffffff ffffff ffffff ffffff ffffff ffffff ffffff ffffff ffffff ffffff ffffff ffffff)

for i in "${!files[@]}"; do
  n=$((i + 1))
  layout=$((i % 4))
  if [[ $layout -eq 0 ]]; then
    decor="drawbox=x=55:y=95:w=610:h=5:color=0x${accents[$i]}:t=fill,drawbox=x=55:y=920:w=610:h=250:color=0x${accents[$i]}@0.12:t=fill"
    title_y="260+18*sin(t*2.4)"
  elif [[ $layout -eq 1 ]]; then
    decor="drawbox=x=0:y=0:w=90:h=1280:color=0x${accents[$i]}:t=fill,drawbox=x=132:y=820:w=520:h=6:color=0x${accents[$i]}:t=fill"
    title_y="340"
  elif [[ $layout -eq 2 ]]; then
    decor="drawbox=x=48:y=100:w=624:h=1080:color=white@0.035:t=fill,drawbox=x=48:y=100:w=624:h=2:color=0x${accents[$i]}:t=fill,drawbox=x=48:y=1178:w=624:h=2:color=0x${accents[$i]}:t=fill"
    title_y="430-22*sin(t*1.8)"
  else
    decor="drawbox=x=80:y=180:w=560:h=560:color=0x${accents[$i]}@0.10:t=fill,drawbox=x='80+60*t':y=850:w=250:h=8:color=0x${accents[$i]}:t=fill"
    title_y="300"
  fi

  ffmpeg -hide_banner -loglevel error -y \
    -f lavfi -i "color=c=0x${bgs[$i]}:s=720x1280:r=24:d=5" \
    -f lavfi -i "anoisesrc=color=pink:amplitude=0.008:d=5:r=48000" \
    -filter_complex "[0:v]${decor},drawbox=x='-250+210*t':y=70:w=220:h=28:color=0x${accents[$i]}@0.85:t=fill,drawtext=fontfile=${font_bold}:text='${titles[$i]}':fontcolor=0x${inks[$i]}:fontsize=58:x='60+8*sin(t*3)':y='${title_y}':alpha='if(lt(t,0.4),t/0.4,1)',drawtext=fontfile=${font}:text='${subs[$i]}':fontcolor=0x${inks[$i]}@0.78:fontsize=28:x=62:y='520+12*cos(t*2)',drawtext=fontfile=${font_bold}:text='${n}/16':fontcolor=0x${accents[$i]}:fontsize=28:x=60:y=1100,drawtext=fontfile=${font}:text='QTB CREATOR STUDIO':fontcolor=0x${inks[$i]}@0.55:fontsize=19:x=60:y=1160,fade=t=in:st=0:d=0.35,fade=t=out:st=4.55:d=0.45,format=yuv420p[v]" \
    -map "[v]" -map 1:a -c:v libx264 -preset veryfast -crf 27 -c:a aac -b:a 64k -shortest -movflags +faststart "$out_dir/${files[$i]}.mp4"
done

echo "Generated ${#files[@]} original vertical template demos in $out_dir"
