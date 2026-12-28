const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("SwapContract V3 -> V4 upgrade (pausable swaps)", function () {
  let admin, funding, user, otherUser, pauser, safeSigner;
  let swapContract; // proxy, on V3 after beforeEach
  let mainToken, mockUSDT, anotherToken, mockPriceFeed, mockRouter;
  let SwapContractV4Factory;

  const DEFAULT_ADMIN_ROLE = ethers.ZeroHash;
  const PAUSER_ROLE = ethers.id("PAUSER_ROLE");
  const PRICE = ethers.parseEther("1.15");

  const routerInterface = new ethers.Interface([
    "function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] calldata path, address to) external payable returns (uint256 amountOut)",
  ]);

  async function upgradeToV4() {
    const upgraded = await upgrades.upgradeProxy(await swapContract.getAddress(), SwapContractV4Factory);
    await upgraded.waitForDeployment();
    return upgraded;
  }

  async function anySwapCalldata(amount) {
    return routerInterface.encodeFunctionData("swapExactTokensForTokens", [
      amount,
      0,
      [await anotherToken.getAddress(), await mockUSDT.getAddress()],
      funding.address,
    ]);
  }

  beforeEach(async function () {
    [admin, funding, user, otherUser, pauser, safeSigner] = await ethers.getSigners();

    const MockToken = await ethers.getContractFactory("MockToken");
    mockUSDT = await MockToken.deploy("Mock USDT", "USDT", 18, admin.address);
    mainToken = await MockToken.deploy("Bobe Token", "BOBE", 18, admin.address);
    anotherToken = await MockToken.deploy("Another Token", "ATK", 18, admin.address);

    const MockV3Aggregator = await ethers.getContractFactory("MockV3Aggregator");
    mockPriceFeed = await MockV3Aggregator.deploy(8, 30000000000); // $300 BNB

    const MockPancakeRouter = await ethers.getContractFactory("MockPancakeRouter");
    mockRouter = await MockPancakeRouter.deploy(await mockUSDT.getAddress());

    // Reproduce on-chain history: V1 -> V2 -> V3.
    const SwapContract = await ethers.getContractFactory("SwapContract");
    swapContract = await upgrades.deployProxy(SwapContract, [admin.address, funding.address], {
      initializer: "initialize",
    });
    await swapContract.waitForDeployment();

    await swapContract.setBnbPriceFeed(await mockPriceFeed.getAddress());
    await swapContract.setUsdtAddress(await mockUSDT.getAddress());
    await swapContract.setSmartRouterAddress(await mockRouter.getAddress());

    await mainToken.mint(await swapContract.getAddress(), ethers.parseEther("1000000"));
    await swapContract.setMainTokenAddress(await mainToken.getAddress());

    await mockUSDT.mint(user.address, ethers.parseEther("10000"));
    await anotherToken.mint(user.address, ethers.parseEther("10000"));
    await mockRouter.setExchangeRate(await anotherToken.getAddress(), await mockUSDT.getAddress(), 2);
    await mockUSDT.mint(await mockRouter.getAddress(), ethers.parseEther("10000"));

    const proxyAddress = await swapContract.getAddress();
    swapContract = await upgrades.upgradeProxy(proxyAddress, await ethers.getContractFactory("SwapContractV2"));
    swapContract = await upgrades.upgradeProxy(proxyAddress, await ethers.getContractFactory("SwapContractV3"));
    await swapContract.setMainTokenPrice(PRICE);

    SwapContractV4Factory = await ethers.getContractFactory("SwapContractV4");
  });

  describe("Upgrade", function () {
    it("validates storage layout V3 -> V4", async function () {
      await upgrades.validateUpgrade(await swapContract.getAddress(), SwapContractV4Factory);
    });

    it("preserves state and starts unpaused", async function () {
      const v4 = await upgradeToV4();
      expect(await v4.mainTokenPriceInUsdt()).to.equal(PRICE);
      expect(await v4.fundingAddress()).to.equal(funding.address);
      expect(await v4.usdtAddress()).to.equal(await mockUSDT.getAddress());
      expect(await v4.mainTokenAddress()).to.equal(await mainToken.getAddress());
      expect(await v4.hasRole(DEFAULT_ADMIN_ROLE, admin.address)).to.equal(true);
      expect(await v4.paused()).to.equal(false);
    });

    it("exposes PAUSER_ROLE administered by DEFAULT_ADMIN_ROLE", async function () {
      const v4 = await upgradeToV4();
      expect(await v4.PAUSER_ROLE()).to.equal(PAUSER_ROLE);
      expect(await v4.getRoleAdmin(PAUSER_ROLE)).to.equal(DEFAULT_ADMIN_ROLE);
    });

    it("PAUSER_ROLE granted on V3 survives the upgrade", async function () {
      await swapContract.grantRole(PAUSER_ROLE, pauser.address);
      const v4 = await upgradeToV4();
      expect(await v4.hasRole(PAUSER_ROLE, pauser.address)).to.equal(true);
      await expect(v4.connect(pauser).pause()).to.emit(v4, "Paused").withArgs(pauser.address);
    });

    it("upgrades through a Safe-owned ProxyAdmin via upgradeAndCall calldata", async function () {
      const proxyAddress = await swapContract.getAddress();
      const proxyAdminAddress = await upgrades.erc1967.getAdminAddress(proxyAddress);
      const proxyAdmin = await ethers.getContractAt(
        ["function transferOwnership(address)", "function owner() view returns (address)"],
        proxyAdminAddress
      );
      await proxyAdmin.transferOwnership(safeSigner.address);

      // Deployer (no longer the owner) can still deploy the implementation.
      const newImpl = await upgrades.prepareUpgrade(proxyAddress, SwapContractV4Factory, { kind: "transparent" });

      const proxyAdminInterface = new ethers.Interface([
        "function upgradeAndCall(address proxy, address implementation, bytes data) payable",
      ]);
      const data = proxyAdminInterface.encodeFunctionData("upgradeAndCall", [proxyAddress, newImpl, "0x"]);

      await expect(admin.sendTransaction({ to: proxyAdminAddress, data })).to.be.reverted;
      await safeSigner.sendTransaction({ to: proxyAdminAddress, data });

      expect(await upgrades.erc1967.getImplementationAddress(proxyAddress)).to.equal(newImpl);
      const v4 = SwapContractV4Factory.attach(proxyAddress);
      expect(await v4.mainTokenPriceInUsdt()).to.equal(PRICE);
      expect(await v4.paused()).to.equal(false);

      // After the upgrade the admin grants PAUSER_ROLE and pauses (on a
      // Safe-administered proxy the Safe sends these).
      await v4.connect(admin).grantRole(PAUSER_ROLE, admin.address);
      await v4.connect(admin).pause();
      expect(await v4.paused()).to.equal(true);
    });
  });

  describe("Pause / unpause", function () {
    let v4;

    beforeEach(async function () {
      v4 = await upgradeToV4();
      await v4.connect(admin).grantRole(PAUSER_ROLE, pauser.address);
    });

    it("admin without PAUSER_ROLE cannot pause", async function () {
      await expect(v4.connect(admin).pause()).to.be.revertedWithCustomError(v4, "AccessControlUnauthorizedAccount");
    });

    it("random user cannot pause", async function () {
      await expect(v4.connect(user).pause()).to.be.revertedWithCustomError(v4, "AccessControlUnauthorizedAccount");
    });

    it("pauser pauses and Paused is emitted", async function () {
      await expect(v4.connect(pauser).pause()).to.emit(v4, "Paused").withArgs(pauser.address);
      expect(await v4.paused()).to.equal(true);
    });

    it("pausing twice reverts with EnforcedPause", async function () {
      await v4.connect(pauser).pause();
      await expect(v4.connect(pauser).pause()).to.be.revertedWithCustomError(v4, "EnforcedPause");
    });

    it("unpausing when not paused reverts with ExpectedPause", async function () {
      await expect(v4.connect(admin).unpause()).to.be.revertedWithCustomError(v4, "ExpectedPause");
    });

    it("pauser cannot unpause", async function () {
      await v4.connect(pauser).pause();
      await expect(v4.connect(pauser).unpause()).to.be.revertedWithCustomError(v4, "AccessControlUnauthorizedAccount");
    });

    it("revoked pauser cannot pause", async function () {
      await v4.connect(admin).revokeRole(PAUSER_ROLE, pauser.address);
      await expect(v4.connect(pauser).pause()).to.be.revertedWithCustomError(v4, "AccessControlUnauthorizedAccount");
    });

    it("all 6 swap functions revert with EnforcedPause while paused", async function () {
      await v4.connect(pauser).pause();
      const usdt = await mockUSDT.getAddress();
      const atk = await anotherToken.getAddress();
      const amount = ethers.parseEther("10");
      const calldata = await anySwapCalldata(amount);

      await mockUSDT.connect(user).approve(await v4.getAddress(), amount * 2n);
      await anotherToken.connect(user).approve(await v4.getAddress(), amount * 2n);

      const calls = [
        () => v4.connect(user).swapNativeToken({ value: ethers.parseEther("1") }),
        () => v4.connect(user).swapNativeTokenTo(otherUser.address, { value: ethers.parseEther("1") }),
        () => v4.connect(user).swapStableTokens(usdt, amount),
        () => v4.connect(user).swapStableTokensTo(otherUser.address, usdt, amount),
        () => v4.connect(user).swapAnyTokens(atk, amount, calldata),
        () => v4.connect(user).swapAnyTokensTo(otherUser.address, atk, amount, calldata),
      ];
      for (const call of calls) {
        await expect(call()).to.be.revertedWithCustomError(v4, "EnforcedPause");
      }
    });

    it("admin functions keep working while paused", async function () {
      await v4.connect(pauser).pause();
      const newPrice = ethers.parseEther("1.2");
      await expect(v4.connect(admin).setMainTokenPrice(newPrice))
        .to.emit(v4, "MainTokenPriceUpdated")
        .withArgs(PRICE, newPrice);
      await v4.connect(admin).allowStableToken(await anotherToken.getAddress());
      expect(await v4.allowedStableTokens(await anotherToken.getAddress())).to.equal(true);
      await v4.connect(admin).grantRole(PAUSER_ROLE, otherUser.address);
      expect(await v4.hasRole(PAUSER_ROLE, otherUser.address)).to.equal(true);
    });

    it("admin unpauses and swaps work again with unchanged events", async function () {
      await v4.connect(pauser).pause();
      await expect(v4.connect(admin).unpause()).to.emit(v4, "Unpaused").withArgs(admin.address);
      expect(await v4.paused()).to.equal(false);

      const bnbAmount = ethers.parseEther("1");
      const bnbUsdt = ethers.parseEther("300");
      await expect(v4.connect(user).swapNativeToken({ value: bnbAmount }))
        .to.emit(v4, "NativeTokenPurchased")
        .withArgs(user.address, user.address, bnbAmount, bnbUsdt, (bnbUsdt * ethers.parseEther("1")) / PRICE);

      const usdtAmount = ethers.parseEther("115");
      await mockUSDT.connect(user).approve(await v4.getAddress(), usdtAmount);
      await expect(v4.connect(user).swapStableTokens(await mockUSDT.getAddress(), usdtAmount))
        .to.emit(v4, "TokensPurchased")
        .withArgs(
          user.address,
          user.address,
          await mockUSDT.getAddress(),
          usdtAmount,
          usdtAmount,
          ethers.parseEther("100")
        );
    });
  });

  describe("Fresh deployment", function () {
    it("initializes unpaused and pause/unpause work", async function () {
      const fresh = await upgrades.deployProxy(SwapContractV4Factory, [admin.address, funding.address], {
        initializer: "initialize",
      });
      await fresh.waitForDeployment();
      expect(await fresh.paused()).to.equal(false);

      await fresh.connect(admin).grantRole(PAUSER_ROLE, admin.address);
      await fresh.connect(admin).pause();
      expect(await fresh.paused()).to.equal(true);
      await fresh.connect(admin).unpause();
      expect(await fresh.paused()).to.equal(false);
    });
  });
});
