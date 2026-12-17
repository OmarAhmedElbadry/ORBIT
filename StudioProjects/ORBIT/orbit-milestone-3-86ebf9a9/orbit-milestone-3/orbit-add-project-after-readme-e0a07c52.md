# ORBIT: رفع ملفات المشروع بعد كوميت الـREADME

الريبو فيه بالفعل أول كوميت فيه `README.md` بس، فماتستخدمش السكريبت القديم المخصص لريبو فاضي. السكريبت ده بيحافظ على الكوميت الموجود ويضيف نسخة `milestone-3` كاملة في كوميت واحد فوقه. الـREADME المؤقت هيبقى مكانه دليل تشغيل المشروع، وتاريخه هيفضل محفوظ.

نزّل `orbit-milestone-3-86ebf9a9.zip` من المحادثة وافتح Git Bash أو WSL أو Linux في نفس مجلد التحميل. لازم يكون اسم وإيميل Git مضبوطين، وحسابك عنده صلاحية الرفع على الريبو.

```bash
(
  set -e
  zip="$PWD/orbit-milestone-3-86ebf9a9.zip"
  remote='https://github.com/OmarAhmedElbadry/ORBIT.git'
  base='a32555abc9353c5567bc405eb105d661eb99b6a9'
  printf '%s  %s\n' '0fea0e270afb087376705f2b87c191cb389c9d0252023c02a550f56ba10c9a87' "$zip" | sha256sum -c -
  work=$(mktemp -d)
  git -c core.autocrlf=false clone --branch main --single-branch "$remote" "$work/repo"
  cd "$work/repo"
  test "$(git rev-parse HEAD)" = "$base" || {
    echo 'The remote has changed. Nothing pushed.' >&2; exit 1;
  }
  unzip -q "$zip" -d "$work"
  cp -R "$work/orbit-milestone-3/." .
  git -c core.autocrlf=false add -- .
  git update-index --chmod=+x scripts/local-memgraph.sh scripts/verify.sh
  test "$(git write-tree)" = '2a704088fb166307cfc6213f2c34b75ed8319c9a' || {
    echo 'Snapshot mismatch. Nothing pushed.' >&2; exit 1;
  }
  git commit -m 'Add ORBIT hackathon project (milestone 3)'
  git push origin main
  git ls-remote origin refs/heads/main
)
```

لو اسم الملف مختلف، عدّل سطر `zip=` بس. لو ظهرت رسالة إن الريبو اتغير، ماتعملش `force push`؛ ابعت رسالة الخطأ عشان نراجع آخر كوميت الأول.
