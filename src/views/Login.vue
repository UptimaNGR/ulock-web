<template>
  <main class="login">
    <div class="login__content">
      <img class="login__logo" src="@/assets/uptima.svg" alt="Uptima">
      <h1 class="login__title">Log in to see your vehicle</h1>
      <v-form ref="form" @submit.prevent="login" v-model="valid">
        <p v-if="error" class="login__error" role="alert">{{ error }}</p>
        <label class="login__label" for="username">Username</label>
        <v-text-field
          id="username"
          v-model="username"
          :rules="[rules.required]"
          name="username"
          autocomplete="username"
          autocapitalize="none"
          outlined
          dense
        ></v-text-field>
        <label class="login__label" for="password">Password</label>
        <v-text-field
          id="password"
          v-model="password"
          :rules="[rules.required, rules.min]"
          :type="show ? 'text' : 'password'"
          name="password"
          autocomplete="current-password"
          outlined
          dense
        >
          <template v-slot:append>
            <button
              type="button"
              class="login__show"
              :aria-label="show ? 'Hide password' : 'Show password'"
              @click="show = !show"
            >
              {{ show ? 'Hide' : 'Show' }}
            </button>
          </template>
        </v-text-field>
        <v-btn
          block
          depressed
          large
          color="primary"
          type="submit"
          :disabled="loading"
          :loading="loading"
        >
          Log in
        </v-btn>
      </v-form>
    </div>
    <footer class="login__help">
      <p>Need help? Call <a href="tel:08168205169">08168205169</a> or <a href="tel:08140710074">08140710074</a></p>
      <p>© Uptima Solutions</p>
    </footer>
  </main>
</template>

<script>
import { mapActions } from 'vuex'

export default {
  data () {
    return {
      loading: false,
      error: null,
      valid: false,
      username: '',
      show: false,
      password: '',
      rules: {
        required: value => !!value || 'Enter this to log in',
        min: v => v.length >= 6 || 'Use at least 6 characters'
      },
      connection: {
        host: 'broker.emqx.io',
        port: 8083,
        endpoint: '/mqtt',
        clean: true, // Reserved session
        connectTimeout: 4000, // Time out
        reconnectPeriod: 4000, // Reconnection interval
        // Certification Information
        clientId: 'mqttjs_3be2c321',
        username: 'emqx_test',
        password: 'emqx_test'
      },
      subscription: {
        topic: 'topic/mqttx',
        qos: 0
      },
      publish: {
        topic: 'topic/browser',
        qos: 0,
        payload: '{ "msg": "Hello, I am browser." }'
      },
      receiveNews: '',
      qosList: [
        { label: 0, value: 0 },
        { label: 1, value: 1 },
        { label: 2, value: 2 }
      ],
      client: {
        connected: false
      },
      subscribeSuccess: false
    }
  },
  methods: {
    ...mapActions(['user']),
    login () {
      if (!this.$refs.form.validate()) return
      this.loading = true
      this.error = null
      const loginURI = 'dashboard-login'
      const loginData = {
        username: this.username,
        password: this.password
      }
      this.$axios
        .post(loginURI, loginData)
        .then((result) => {
          const data = { token: result.data.data.token, username: this.username }
          this.user(data)
          this.$router.push('/')
        })
        .catch((err) => {
          console.log(err)
          const status = err.response && err.response.status
          this.error = status === 401 || status === 404
            ? 'Wrong username or password.'
            : 'Couldn’t log in. Check your connection and try again.'
          this.loading = false
        })
    }
  }
}
</script>

<style lang="scss" scoped>
.login {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 24px 20px;
  background: var(--surface);

  &__content {
    width: 100%;
    max-width: 360px;
    margin: auto 0;
    padding: 32px 0;
  }

  &__logo {
    display: block;
    width: 120px;
    margin-bottom: 32px;
  }

  &__title {
    margin-bottom: 24px;
    font-size: 24px;
    line-height: 32px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  &__label {
    display: block;
    margin-bottom: 8px;
    font-size: 14px;
    font-weight: 500;
  }

  ::v-deep .v-text-field--outlined.v-input--dense > .v-input__control > .v-input__slot {
    min-height: 44px;
  }

  &__error {
    padding-bottom: 16px;
    color: var(--negative);
  }

  &__show {
    min-width: 44px;
    min-height: 44px;
    margin: -10px 0;
    font-size: 14px;
    font-weight: 500;
    color: var(--muted);
  }

  &__help {
    font-size: 14px;
    line-height: 22px;
    text-align: center;
    color: var(--muted);

    a {
      padding: 14px 2px;
    }
  }
}
</style>
