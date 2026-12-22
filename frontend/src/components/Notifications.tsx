import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import axios from "axios";
import { EmailOutlined, PhoneIphoneOutlined } from "@mui/icons-material";
import { Switch } from "@/components/ui/switch";

const notificationTypes = [
    { key: "newMessage", title: "New Message", description: "When you receive a new message." },
    { key: "newRequest", title: "New Request", description: "When you receive a new booking request." },
    { key: "bookingReminder", title: "Booking Reminder", description: "Receive reminders before your scheduled bookings." },
] as const;

type NotificationKey = (typeof notificationTypes)[number]["key"];
type ChannelKey = "email" | "phone";
type ChannelPreferences = Record<NotificationKey, boolean>;
type NotificationPreferences = Record<ChannelKey, ChannelPreferences>;
type LoadState = "loading" | "ready" | "error";

type EmailDeliveryInfo = {
    address: string | null;
    verified: boolean;
    verificationRequired: boolean;
    deliveryConfigured: boolean;
};

// A factory rather than a shared constant: two channels pointing at one object
// means a future in-place edit to either would silently change both.
// Mirrors the server defaults so the toggles render in their eventual state
// instead of flickering from off to on once the request lands.
function createDefaultPreferences(): NotificationPreferences {
    return {
        email: { newMessage: true, newRequest: true, bookingReminder: true },
        phone: { newMessage: true, newRequest: true, bookingReminder: true },
    };
}

function NotificationChannel(props: {
    channel: ChannelKey;
    icon: ReactNode;
    title: string;
    description: string;
    note?: string | null;
    preferences: ChannelPreferences;
    disabled: boolean;
    onToggle: (channel: ChannelKey, key: NotificationKey, enabled: boolean) => void;
}){
    return(
        <section className="settings-notifications-panel">
            <div className="settings-notifications-panel-header">
                <span className="settings-notifications-panel-icon">{props.icon}</span>
                <div>
                    <h3>{props.title}</h3>
                    <p>{props.description}</p>
                    {props.note && <p className="settings-notifications-note">{props.note}</p>}
                </div>
            </div>
            {notificationTypes.map((notificationType) => {
                const toggleId = `${props.channel}-${notificationType.key}`;

                return(
                    <div className="settings-notifications-row" key={notificationType.key}>
                        <label className="settings-notifications-row-label" htmlFor={toggleId}>
                            <span className="settings-notifications-row-title">{notificationType.title}</span>
                            <span className="settings-notifications-row-subtitle">{notificationType.description}</span>
                        </label>
                        <Switch
                            id={toggleId}
                            className="settings-notifications-switch"
                            checked={props.preferences[notificationType.key]}
                            disabled={props.disabled}
                            onCheckedChange={(checked) => props.onToggle(props.channel, notificationType.key, checked)}
                            aria-label={`${props.title} — ${notificationType.title}`}
                        />
                    </div>
                );
            })}
        </section>
    )
}

export default function Notifications(){
    const [preferences, setPreferences] = useState<NotificationPreferences>(createDefaultPreferences);
    const [emailDelivery, setEmailDelivery] = useState<EmailDeliveryInfo | null>(null);
    const [loadState, setLoadState] = useState<LoadState>("loading");
    const [saveError, setSaveError] = useState("");

    // Bumped to re-run the load effect, both for the retry button and to resync
    // after a failed save.
    const [reloadToken, setReloadToken] = useState(0);

    // Saves can finish out of order. Each one records its number here, and only
    // the most recent is allowed to settle the displayed state.
    const latestSaveId = useRef(0);

    useEffect(() => {
        const controller = new AbortController();
        setLoadState("loading");

        axios.get("/api/notifications/preferences", { signal: controller.signal })
            .then(({ data }) => {
                setPreferences(data.preferences);
                setEmailDelivery(data.email ?? null);
                setLoadState("ready");
            })
            .catch((error) => {
                // We aborted this one on purpose, so there is nothing to report.
                if(axios.isCancel(error)) return;
                setLoadState("error");
            });

        return () => controller.abort();
    }, [reloadToken]);

    async function updatePreference(channel: ChannelKey, key: NotificationKey, enabled: boolean){
        latestSaveId.current += 1;
        const saveId = latestSaveId.current;

        setSaveError("");
        // Applied straight away so the toggle feels instant.
        setPreferences((current) => ({ ...current, [channel]: { ...current[channel], [key]: enabled } }));

        try{
            const { data } = await axios.patch("/api/notifications/preferences", {
                preferences: { [channel]: { [key]: enabled } },
            });

            // The reply carries every toggle, so an older reply would undo any
            // toggle flipped after it was sent. Only the newest may apply it.
            if(saveId === latestSaveId.current){
                setPreferences(data.preferences);
            }
        }catch(error){
            const message = axios.isAxiosError(error) ? error.response?.data?.error : undefined;
            setSaveError(typeof message === "string" ? message : "We couldn't save that change. Please try again.");
            // Reverting by inverting this one toggle would be wrong whenever
            // other toggles changed in the meantime, so ask the server instead.
            setReloadToken((token) => token + 1);
        }
    }

    // Only surface a note when something would actually stop the email arriving.
    let emailNote: string | null = null;
    if(emailDelivery){
        if(!emailDelivery.address){
            emailNote = "We don't have an email address for your account yet, so these emails can't be delivered.";
        }else if(!emailDelivery.deliveryConfigured){
            emailNote = "Email delivery isn't configured on this server, so these emails won't be sent.";
        }else if(emailDelivery.verificationRequired && !emailDelivery.verified){
            emailNote = `${emailDelivery.address} hasn't been verified yet, so these emails won't be sent until it is.`;
        }
    }

    return(
        <div className="settings-notifications-container">
            <div className="settings-notifications-header">
                <h2>Notifications</h2>
                <p>Choose how you want to be notified.</p>
                {loadState === "error" && (
                    <p className="settings-notifications-error">
                        We couldn't load your notification settings, so these toggles aren't editable.{" "}
                        <button
                            type="button"
                            className="settings-notifications-retry"
                            onClick={() => setReloadToken((token) => token + 1)}
                        >
                            Try again
                        </button>
                    </p>
                )}
                {saveError && <p className="settings-notifications-error">{saveError}</p>}
            </div>

            <NotificationChannel
                channel="email"
                icon={<EmailOutlined />}
                title="Email Notifications"
                description="Receive notifications to your email address."
                note={emailNote}
                preferences={preferences.email}
                disabled={loadState !== "ready"}
                onToggle={updatePreference}
            />

            <NotificationChannel
                channel="phone"
                icon={<PhoneIphoneOutlined />}
                title="Phone Notifications"
                description="Receive push notifications on your phone."
                preferences={preferences.phone}
                disabled={loadState !== "ready"}
                onToggle={updatePreference}
            />
        </div>
    )
}
