Component({
  properties: {
    activity: {
      type: Object,
      value: {}
    },
    theme: {
      type: String,
      value: 'pop'
    }
  },

  data: {
    // 封面加载失败时回退到渐变底色，避免出现破图
    coverFailed: false
  },

  observers: {
    'activity.cover': function () {
      if (this.data.coverFailed) this.setData({ coverFailed: false })
    }
  },

  methods: {
    onTap() {
      if (!this.data.activity || !this.data.activity._id) return
      this.triggerEvent('select', { id: this.data.activity._id })
    },

    onCoverError() {
      this.setData({ coverFailed: true })
    }
  }
})
