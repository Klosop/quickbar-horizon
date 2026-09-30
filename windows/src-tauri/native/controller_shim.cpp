#include <GameInput.h>
#include <Windows.h>
#include <atomic>
#include <cstdint>

using GuideCallback = void(__cdecl *)(bool pressed);

namespace {
std::atomic<IGameInput*> g_input{nullptr};
std::atomic<GameInputCallbackToken> g_guide_token{GAMEINPUT_INVALID_CALLBACK_TOKEN_VALUE};
std::atomic<GuideCallback> g_guide_callback{nullptr};
int8_t g_left_x = 0;
int8_t g_left_y = 0;

int8_t update_axis(float value, int8_t current) {
    constexpr float engage_threshold = 0.65f;
    constexpr float release_threshold = 0.45f;

    if (current > 0 && value > release_threshold) return 1;
    if (current < 0 && value < -release_threshold) return -1;
    if (value > engage_threshold) return 1;
    if (value < -engage_threshold) return -1;
    return 0;
}

void CALLBACK on_system_button(
    GameInputCallbackToken,
    void*,
    IGameInputDevice*,
    uint64_t,
    GameInputSystemButtons current,
    GameInputSystemButtons previous) {
    const bool is_pressed = (current & GameInputSystemButtonGuide) != 0;
    const bool was_pressed = (previous & GameInputSystemButtonGuide) != 0;
    if (is_pressed == was_pressed) {
        return;
    }

    if (auto callback = g_guide_callback.load()) {
        callback(is_pressed);
    }
}
}

extern "C" __declspec(dllexport) int qh_gameinput_start(GuideCallback callback) {
    if (g_input.load() != nullptr) {
        g_guide_callback.store(callback);
        return 0;
    }

    IGameInput* input = nullptr;
    const HRESULT create_result = GameInputCreate(&input);
    if (FAILED(create_result) || input == nullptr) {
        return static_cast<int>(create_result);
    }

    g_guide_callback.store(callback);
    input->SetFocusPolicy(GameInputDefaultFocusPolicy);

    GameInputCallbackToken token = GAMEINPUT_INVALID_CALLBACK_TOKEN_VALUE;
    const HRESULT callback_result = input->RegisterSystemButtonCallback(
        nullptr,
        GameInputSystemButtonGuide,
        nullptr,
        on_system_button,
        &token);

    if (FAILED(callback_result)) {
        input->Release();
        g_guide_callback.store(nullptr);
        return static_cast<int>(callback_result);
    }

    g_guide_token.store(token);
    g_input.store(input);
    return 0;
}

extern "C" __declspec(dllexport) void qh_gameinput_stop() {
    IGameInput* input = g_input.exchange(nullptr);
    if (input == nullptr) {
        return;
    }

    const auto token = g_guide_token.exchange(GAMEINPUT_INVALID_CALLBACK_TOKEN_VALUE);
    if (token != GAMEINPUT_INVALID_CALLBACK_TOKEN_VALUE) {
        input->UnregisterCallback(token, 1000000);
    }

    g_guide_callback.store(nullptr);
    g_left_x = 0;
    g_left_y = 0;
    input->Release();
}

extern "C" __declspec(dllexport) bool qh_gameinput_connected() {
    IGameInput* input = g_input.load();
    if (input == nullptr) {
        return false;
    }

    IGameInputReading* reading = nullptr;
    const bool connected =
        SUCCEEDED(input->GetCurrentReading(GameInputKindGamepad, nullptr, &reading)) &&
        reading != nullptr;
    if (reading != nullptr) {
        reading->Release();
    }
    return connected;
}

extern "C" __declspec(dllexport) uint32_t qh_gameinput_poll() {
    IGameInput* input = g_input.load();
    if (input == nullptr) {
        return 0;
    }

    IGameInputReading* reading = nullptr;
    if (FAILED(input->GetCurrentReading(GameInputKindGamepad, nullptr, &reading)) || reading == nullptr) {
        return 0;
    }

    GameInputGamepadState state{};
    uint32_t result = 0;
    if (reading->GetGamepadState(&state)) {
        result = static_cast<uint32_t>(state.buttons);

        g_left_x = update_axis(state.leftThumbstickX, g_left_x);
        g_left_y = update_axis(state.leftThumbstickY, g_left_y);
        if (g_left_y > 0) result |= 0x00010000;
        if (g_left_y < 0) result |= 0x00020000;
        if (g_left_x < 0) result |= 0x00040000;
        if (g_left_x > 0) result |= 0x00080000;
    }

    reading->Release();
    return result;
}
