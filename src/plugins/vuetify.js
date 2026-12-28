import Vue from 'vue'
import Vuetify from 'vuetify/lib/framework'

Vue.use(Vuetify)

export default new Vuetify({
  theme: {
    themes: {
      light: {
        primary: '#1D6AE0',
        secondary: '#000000',
        third: '#FFFFFF',
        accent: '#3887F6',
        error: '#C4242A',
        info: '#2196F3',
        success: '#4CAF50',
        warning: '#FFC107',
        background: '#F0F0F2'
      }
    }
  }
})
