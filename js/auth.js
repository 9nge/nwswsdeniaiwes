import { auth } from "./firebase.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const $ = (id) => document.getElementById(id);

let authMode = "login";

function setAuthMode(mode) {
  authMode = mode;
  if (mode === "login") {
    $("authSubtitle").textContent = "Войдите в свой аккаунт";
    $("authSubmit").querySelector(".btn-text").textContent = "Войти";
    $("switchText").textContent = "Нет аккаунта?";
    $("switchMode").textContent = "Зарегистрироваться";
    $("nameInput").classList.add("hidden");
    $("passwordInput").setAttribute("autocomplete", "current-password");
  } else {
    $("authSubtitle").textContent = "Создайте аккаунт NineAI";
    $("authSubmit").querySelector(".btn-text").textContent = "Зарегистрироваться";
    $("switchText").textContent = "Уже есть аккаунт?";
    $("switchMode").textContent = "Войти";
    $("nameInput").classList.remove("hidden");
    $("passwordInput").setAttribute("autocomplete", "new-password");
  }
  $("authError").textContent = "";
}

function setLoading(loading) {
  const btn = $("authSubmit");
  btn.disabled = loading;
  btn.querySelector(".btn-text").classList.toggle("hidden", loading);
  btn.querySelector(".btn-loader").classList.toggle("hidden", !loading);
}

function getErrorMessage(code) {
  const map = {
    "auth/email-already-in-use": "Этот email уже зарегистрирован",
    "auth/invalid-email": "Некорректный email",
    "auth/weak-password": "Слишком слабый пароль (минимум 6 символов)",
    "auth/user-not-found": "Пользователь с таким email не найден",
    "auth/wrong-password": "Неверный пароль",
    "auth/invalid-credential": "Неверный email или пароль",
    "auth/too-many-requests": "Слишком много попыток. Попробуйте позже",
    "auth/network-request-failed": "Проблема с сетью. Проверьте соединение",
    "auth/popup-closed-by-user": "Окно входа закрыто",
    "auth/cancelled-popup-request": "Вход отменён",
    "auth/popup-blocked": "Браузер заблокировал окно входа. Разрешите всплывающие окна",
    "auth/unauthorized-domain": "Этот домен не добавлен в Authorized domains в Firebase",
    "auth/operation-not-allowed": "Вход через Google не включён в консоли Firebase",
    "auth/account-exists-with-different-credential": "Аккаунт с таким email уже создан другим способом входа"
  };
  return map[code] || "Ошибка: " + code;
}

$("googleBtn").addEventListener("click", async () => {
  const btn = $("googleBtn");
  $("authError").textContent = "";
  btn.disabled = true;
  btn.classList.add("loading");
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await signInWithPopup(auth, provider);
  } catch (err) {
    if (err.code !== "auth/cancelled-popup-request") {
      $("authError").textContent = getErrorMessage(err.code);
    }
  } finally {
    btn.disabled = false;
    btn.classList.remove("loading");
  }
});

$("switchMode").addEventListener("click", (e) => {
  e.preventDefault();
  setAuthMode(authMode === "login" ? "register" : "login");
});

$("authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("emailInput").value.trim();
  const password = $("passwordInput").value;
  const name = $("nameInput").value.trim();

  if (password.length < 6) {
    $("authError").textContent = "Пароль должен быть не менее 6 символов";
    return;
  }

  setLoading(true);
  $("authError").textContent = "";

  try {
    if (authMode === "register") {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (name) await updateProfile(cred.user, { displayName: name });
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
  } catch (err) {
    $("authError").textContent = getErrorMessage(err.code);
    setLoading(false);
  }
});

onAuthStateChanged(auth, (user) => {
  if (user) {
    window.location.href = "chat.html";
    return;
  }
  $("authCard").style.visibility = "visible";
  setLoading(false);
  setAuthMode("login");
});