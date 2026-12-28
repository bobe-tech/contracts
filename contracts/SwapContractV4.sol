// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";

import {AggregatorV3Interface} from "@chainlink/contracts/src/v0.8/shared/interfaces/AggregatorV3Interface.sol";

/// @custom:oz-upgrades-from SwapContractV3
contract SwapContractV4 is Initializable, AccessControlUpgradeable, ReentrancyGuardUpgradeable, PausableUpgradeable {
    using Math for uint256;
    using SafeERC20 for IERC20;

    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    // Storage layout MUST match SwapContract V1/V2/V3 exactly (same order, same types).
    // PausableUpgradeable keeps its flag in ERC-7201 namespaced storage, so it does
    // not shift these slots.
    AggregatorV3Interface public bnbPriceFeed;

    address public fundingAddress;
    address public mainTokenAddress;
    bool private mainTokenInitialized;
    uint256 public mainTokenPriceInUsdt;

    address public smartRouterAddress;

    address public usdtAddress;

    mapping(address => bool) public allowedStableTokens;

    event TokenAllowed(address token);
    event TokenDisallowed(address token);
    event MainTokenSet(address mainToken);
    event FundingAddressSet(address newAddress);
    event UsdtAddressSet(address newUsdtAddress);
    event BnbPriceFeedSet(address newPriceFeedAddress);
    event SmartRouterSet(address newRouterAddress);

    event MainTokenPriceUpdated(uint256 oldPrice, uint256 newPrice);

    event NativeTokenPurchased(
        address indexed payer,
        address indexed recipient,
        uint256 bnbAmount,
        uint256 usdtValue,
        uint256 mainTokenAmount
    );

    event TokensPurchased(
        address indexed payer,
        address indexed recipient,
        address tokenIn,
        uint256 tokenInAmount,
        uint256 usdtValue,
        uint256 mainTokenAmount
    );

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address adminMultisigAddress, address fundingMultisigAddress) public initializer {
        __AccessControl_init();
        __ReentrancyGuard_init();
        __Pausable_init();

        _grantRole(DEFAULT_ADMIN_ROLE, adminMultisigAddress);
        setFundingAddress(fundingMultisigAddress);

        mainTokenPriceInUsdt = 1_100_000_000_000_000_000;
        mainTokenInitialized = false;
    }

    function setUsdtAddress(address newUsdtAddress) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(newUsdtAddress != address(0), "USDT address cannot be zero");
        usdtAddress = newUsdtAddress;

        if (!allowedStableTokens[newUsdtAddress]) {
            allowStableToken(newUsdtAddress);
        }

        emit UsdtAddressSet(newUsdtAddress);
    }

    function setBnbPriceFeed(address newPriceFeedAddress) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(newPriceFeedAddress != address(0), "Price feed address cannot be zero");
        bnbPriceFeed = AggregatorV3Interface(newPriceFeedAddress);
        emit BnbPriceFeedSet(newPriceFeedAddress);
    }

    function setSmartRouterAddress(address newRouterAddress) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(newRouterAddress != address(0), "Router address cannot be zero");
        smartRouterAddress = newRouterAddress;
        emit SmartRouterSet(newRouterAddress);
    }

    function setMainTokenAddress(address newMainTokenAddress) public onlyRole(DEFAULT_ADMIN_ROLE) {
        require(!mainTokenInitialized, "Main token address can only be set once");
        require(newMainTokenAddress != address(0), "Invalid main token address");

        uint256 tokenBalance = IERC20(newMainTokenAddress).balanceOf(address(this));
        require(tokenBalance > 0, "No tokens available on contract balance");

        mainTokenAddress = newMainTokenAddress;
        mainTokenInitialized = true;
        emit MainTokenSet(newMainTokenAddress);
    }

    function setFundingAddress(address newFundingAddress) public onlyRole(DEFAULT_ADMIN_ROLE) {
        require(newFundingAddress != address(0), "Invalid funding address");
        fundingAddress = newFundingAddress;
        emit FundingAddressSet(newFundingAddress);
    }

    function setMainTokenPrice(uint256 newPrice) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(newPrice > 0, "Price must be greater than 0");
        uint256 oldPrice = mainTokenPriceInUsdt;
        mainTokenPriceInUsdt = newPrice;
        emit MainTokenPriceUpdated(oldPrice, newPrice);
    }

    function allowStableToken(address token) public onlyRole(DEFAULT_ADMIN_ROLE) {
        require(token != address(0), "Zero address not allowed");
        require(!allowedStableTokens[token], "Token already allowed");

        bool isValidToken = false;
        try IERC20Metadata(token).decimals() returns (uint8) {
            isValidToken = true;
        } catch {}

        require(isValidToken, "Token must support IERC20Metadata interface");

        allowedStableTokens[token] = true;
        emit TokenAllowed(token);
    }

    function disallowStableToken(address tokenAddress) public onlyRole(DEFAULT_ADMIN_ROLE) {
        require(allowedStableTokens[tokenAddress], "Token not found in allowed lists");
        require(tokenAddress != usdtAddress, "Cannot disallow USDT");
        allowedStableTokens[tokenAddress] = false;

        emit TokenDisallowed(tokenAddress);
    }

    function convertDecimals(uint256 value, uint256 sourceDecimals, uint256 targetDecimals) public pure returns (uint256) {
        if (sourceDecimals == targetDecimals) return value;
        else if (sourceDecimals > targetDecimals) return value / (10 ** (sourceDecimals - targetDecimals));
        else return value * (10 ** (targetDecimals - sourceDecimals));
    }

    function convertBnbToUsdt(uint256 amount) public view returns (uint256) {
        (, int256 price, , uint256 updatedAt, ) = bnbPriceFeed.latestRoundData();

        require(price > 0, "Invalid price");
        require(block.timestamp - updatedAt <= 1 hours, "Oracle data too old");

        uint8 priceDecimals = bnbPriceFeed.decimals();
        uint256 usdtPriceValue = convertDecimals(uint256(price), priceDecimals, 18);

        return (usdtPriceValue * amount) / 1e18;
    }

    // --- Pause control ---

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    // Only the admin can resume swaps: a compromised pauser key can stop them, not restart them.
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    // --- Public swap functions (V1-compatible wrappers) ---

    function swapNativeToken() external payable whenNotPaused nonReentrant {
        _swapNativeToken(msg.sender);
    }

    function swapStableTokens(address token, uint256 amountIn) external whenNotPaused nonReentrant {
        _swapStableTokens(msg.sender, token, amountIn);
    }

    function swapAnyTokens(address tokenIn, uint256 amountIn, bytes calldata swapCalldata) external payable whenNotPaused nonReentrant {
        _swapAnyTokens(msg.sender, tokenIn, amountIn, swapCalldata);
    }

    // --- New V2 public swap functions with explicit recipient ---

    function swapNativeTokenTo(address recipient) external payable whenNotPaused nonReentrant {
        _swapNativeToken(recipient);
    }

    function swapStableTokensTo(address recipient, address token, uint256 amountIn) external whenNotPaused nonReentrant {
        _swapStableTokens(recipient, token, amountIn);
    }

    function swapAnyTokensTo(
        address recipient,
        address tokenIn,
        uint256 amountIn,
        bytes calldata swapCalldata
    ) external payable whenNotPaused nonReentrant {
        _swapAnyTokens(recipient, tokenIn, amountIn, swapCalldata);
    }

    // --- Internal swap helpers ---

    function _swapNativeToken(address recipient) internal {
        require(recipient != address(0), "Recipient cannot be zero address");
        uint256 tokenAmount = msg.value;
        require(tokenAmount > 0, "Amount must be greater than 0");
        require(mainTokenInitialized, "Main token address must be set first");

        (bool success, ) = payable(fundingAddress).call{value: msg.value}("");
        require(success, "Failed to send BNB");

        uint256 usdtValue = convertBnbToUsdt(tokenAmount);
        require(usdtValue > 0, "Failed to get price");

        uint256 mainTokenAmount = (usdtValue * 1e18) / mainTokenPriceInUsdt;
        require(IERC20(mainTokenAddress).balanceOf(address(this)) >= mainTokenAmount, "Insufficient main token balance");
        IERC20(mainTokenAddress).safeTransfer(recipient, mainTokenAmount);

        emit NativeTokenPurchased(msg.sender, recipient, tokenAmount, usdtValue, mainTokenAmount);
    }

    function _swapStableTokens(address recipient, address token, uint256 amountIn) internal {
        require(recipient != address(0), "Recipient cannot be zero address");
        require(amountIn > 0, "Amount must be greater than 0");
        require(allowedStableTokens[token], "Token not allowed");
        require(mainTokenInitialized, "Main token address must be set first");

        uint256 fundingBalanceBefore = IERC20(token).balanceOf(fundingAddress);
        IERC20(token).safeTransferFrom(msg.sender, fundingAddress, amountIn);
        uint256 fundingBalanceAfter = IERC20(token).balanceOf(fundingAddress);
        uint256 actualAmountIn = fundingBalanceAfter - fundingBalanceBefore;
        require(actualAmountIn > 0, "No tokens received");

        uint8 tokenDecimals = IERC20Metadata(token).decimals();
        uint256 usdtValue = convertDecimals(actualAmountIn, tokenDecimals, 18);

        uint256 mainTokenAmount = (usdtValue * 1e18) / mainTokenPriceInUsdt;
        require(IERC20(mainTokenAddress).balanceOf(address(this)) >= mainTokenAmount, "Insufficient main token balance");
        IERC20(mainTokenAddress).safeTransfer(recipient, mainTokenAmount);

        emit TokensPurchased(msg.sender, recipient, token, actualAmountIn, usdtValue, mainTokenAmount);
    }

    function _swapAnyTokens(
        address recipient,
        address tokenIn,
        uint256 amountIn,
        bytes calldata swapCalldata
    ) internal {
        require(recipient != address(0), "Recipient cannot be zero address");
        require(amountIn > 0, "Amount must be greater than 0");
        require(mainTokenInitialized, "Main token address must be set first");
        require(!allowedStableTokens[tokenIn], "Use swapStableTokens for stablecoins");
        require(smartRouterAddress != address(0), "Router address not set");
        require(usdtAddress != address(0), "USDT address not set");

        uint256 usdtBefore = IERC20(usdtAddress).balanceOf(fundingAddress);

        uint256 tokenBalanceBefore = IERC20(tokenIn).balanceOf(address(this));
        IERC20(tokenIn).safeTransferFrom(msg.sender, address(this), amountIn);
        uint256 tokenBalanceAfter = IERC20(tokenIn).balanceOf(address(this));
        uint256 actualAmountIn = tokenBalanceAfter - tokenBalanceBefore;
        require(actualAmountIn > 0, "No tokens received");

        IERC20(tokenIn).approve(smartRouterAddress, actualAmountIn);

        (bool success, ) = smartRouterAddress.call{value: msg.value}(swapCalldata);
        require(success, "Swap failed");

        IERC20(tokenIn).approve(smartRouterAddress, 0);

        uint256 usdtAfter = IERC20(usdtAddress).balanceOf(fundingAddress);
        uint256 usdtReceived = usdtAfter - usdtBefore;
        require(usdtReceived > 0, "No USDT received");

        uint256 mainTokenAmount = (usdtReceived * 1e18) / mainTokenPriceInUsdt;
        require(mainTokenAmount > 0, "Main token amount is zero");
        require(IERC20(mainTokenAddress).balanceOf(address(this)) >= mainTokenAmount, "Insufficient main token balance");

        IERC20(mainTokenAddress).safeTransfer(recipient, mainTokenAmount);

        emit TokensPurchased(msg.sender, recipient, tokenIn, actualAmountIn, usdtReceived, mainTokenAmount);
    }
}
