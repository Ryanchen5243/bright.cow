import axios from "axios";
import { auth } from "../firebase/firebase";

// The backend's verifyFirebaseToken middleware expects an `Authorization:
// Bearer <firebase id token>` header. Existing call sites import the default
// axios instance directly, so registering one interceptor here covers all of
// them rather than requiring each to build the header itself.

let installed = false;

function isSameOriginRequest(url: string | undefined) {
    // Every backend call in this app uses a relative path that vite proxies.
    // Anything absolute is a third party that must not receive our token.
    return !url || !/^[a-z][a-z0-9+.-]*:\/\//i.test(url);
}

export function installAuthInterceptor() {
    if (installed) {
        return;
    }
    installed = true;

    axios.interceptors.request.use(async (config) => {
        if (!isSameOriginRequest(config.url)) {
            return config;
        }

        const user = auth.currentUser;
        if (!user) {
            return config;
        }

        // getIdToken serves the cached token until it is close to expiring,
        // so this does not add a network round trip to every request.
        const token = await user.getIdToken();
        config.headers.set("Authorization", `Bearer ${token}`);
        return config;
    });
}
