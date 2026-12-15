// Toasts, SweetAlert dialogs and alert() do not go through JSX, so their text is translated here.
import Swal from "sweetalert2";
import { toast } from "react-toastify";
import { translate } from "./translate";

const SWAL_TEXT = ["title", "text", "html", "footer", "confirmButtonText", "cancelButtonText", "denyButtonText", "inputPlaceholder"];

export function installPopupTranslation() {
  ["success", "error", "info", "warn", "warning", "loading"].forEach((name) => {
    const original = toast[name];
    if (original) toast[name] = (content, options) => original(translate(content), options);
  });

  const fire = Swal.fire.bind(Swal);
  Swal.fire = (...args) => {
    if (args.length === 1 && args[0] && typeof args[0] === "object") {
      const options = { ...args[0] };
      SWAL_TEXT.forEach((name) => {
        if (options[name] !== undefined) options[name] = translate(options[name]);
      });
      return fire({ confirmButtonText: translate("OK"), cancelButtonText: translate("Cancel"), ...options });
    }
    return fire(...args.map((arg, i) => (i < 2 ? translate(arg) : arg)));
  };

  const alert = window.alert.bind(window);
  window.alert = (message) => alert(translate(message));
}
